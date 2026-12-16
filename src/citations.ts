// Lazy-loaded pure-JS BibTeX / CSL-JSON citation and bibliography engine
// backed by @citation-js/core, @citation-js/plugin-bibtex, and @citation-js/plugin-csl.
import fs from 'fs';
import path from 'path';
import type MarkdownIt from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';

export interface CitationItemInput {
  id: string;
  suppressAuthor?: boolean;
  locator?: string;
}

export interface CitationManagerOptions {
  bibFiles: string[];
  style?: string;
  baseDir: string;
  onMissingKey?: (key: string) => void;
}

const IEEE_CSL_XML = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" demote-non-dropping-particle="sort-only">
  <info><title>IEEE</title><id>http://www.zotero.org/styles/ieee</id></info>
  <citation collapse="citation-number">
    <sort><key variable="citation-number"/></sort>
    <layout prefix="[" suffix="]" delimiter=", ">
      <text variable="citation-number"/>
      <group prefix=", "><text variable="locator"/></group>
    </layout>
  </citation>
  <bibliography entry-spacing="0" second-field-align="flush">
    <layout suffix=".">
      <text variable="citation-number" prefix="[" suffix="] "/>
      <names variable="author" suffix=", "><name and="text" initialize-with=". "/></names>
      <text variable="title" quotes="true" suffix=", "/>
      <text variable="container-title" font-style="italic" suffix=", "/>
      <date variable="issued"><date-part name="year"/></date>
    </layout>
  </bibliography>
</style>`;

const CHICAGO_CSL_XML = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" demote-non-dropping-particle="sort-only">
  <info><title>Chicago Author-Date</title><id>http://www.zotero.org/styles/chicago-author-date</id></info>
  <citation et-al-min="4" et-al-use-first="1" disambiguate-add-year-suffix="true">
    <layout prefix="(" suffix=")" delimiter="; ">
      <group delimiter=", ">
        <group delimiter=" ">
          <names variable="author"><name form="short" and="text"/><substitute><text variable="title" form="short"/></substitute></names>
          <date variable="issued"><date-part name="year"/></date>
        </group>
        <text variable="locator"/>
      </group>
    </layout>
  </citation>
  <bibliography>
    <sort><key variable="author"/><key variable="issued"/></sort>
    <layout suffix=".">
      <names variable="author" suffix=". "><name and="text" name-as-sort-order="first"/></names>
      <date variable="issued" suffix=". "><date-part name="year"/></date>
      <text variable="title" suffix=". "/>
      <text variable="container-title" font-style="italic"/>
    </layout>
  </bibliography>
</style>`;

interface CitationJsRuntime {
  Cite: new (data?: unknown) => {
    data: Array<{ id: string; author?: Array<{ family?: string; literal?: string }>; issued?: { 'date-parts'?: number[][] } }>;
    format: (format: string, options?: Record<string, unknown>) => string;
  };
  plugins: {
    config: {
      get: (name: string) => {
        styles: {
          has?: (name: string) => boolean;
          add: (name: string, xml: string) => void;
        };
      };
    };
  };
}

let cachedRuntime: CitationJsRuntime | null = null;

function getCitationJs(): CitationJsRuntime {
  if (cachedRuntime) {
    return cachedRuntime;
  }
  // Lazy-load heavy citation-js modules only when bibliography support is actually used.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const core = require('@citation-js/core') as CitationJsRuntime;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@citation-js/plugin-bibtex');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('@citation-js/plugin-csl');

  const cslConfig = core.plugins.config.get('@csl');
  if (cslConfig?.styles) {
    cslConfig.styles.add('ieee', IEEE_CSL_XML);
    cslConfig.styles.add('chicago', CHICAGO_CSL_XML);
  }

  cachedRuntime = core;
  return core;
}

export class CitationManager {
  private readonly runtime: CitationJsRuntime;
  private readonly citeInstance: InstanceType<CitationJsRuntime['Cite']>;
  private readonly entriesByKey = new Map<string, { id: string; author?: Array<{ family?: string; literal?: string }>; issued?: { 'date-parts'?: number[][] } }>();
  private readonly templateName: string;
  private readonly onMissingKey?: (key: string) => void;

  private constructor(
    runtime: CitationJsRuntime,
    citeInstance: InstanceType<CitationJsRuntime['Cite']>,
    templateName: string,
    onMissingKey?: (key: string) => void,
  ) {
    this.runtime = runtime;
    this.citeInstance = citeInstance;
    this.templateName = templateName;
    this.onMissingKey = onMissingKey;

    for (const entry of citeInstance.data) {
      if (entry && typeof entry.id === 'string') {
        this.entriesByKey.set(entry.id, entry);
      }
    }
  }

  static create(options: CitationManagerOptions): CitationManager {
    const runtime = getCitationJs();
    const allEntries: unknown[] = [];

    for (const bibFile of options.bibFiles) {
      const absPath = path.isAbsolute(bibFile) ? bibFile : path.resolve(options.baseDir, bibFile);
      if (!fs.existsSync(absPath)) {
        throw new Error(`Bibliography file not found: '${absPath}'.`);
      }
      const raw = fs.readFileSync(absPath, 'utf8');
      const parsed = new runtime.Cite(raw);
      allEntries.push(...parsed.data);
    }

    const citeInstance = new runtime.Cite(allEntries);
    let templateName = (options.style || 'apa').trim() || 'apa';
    if (templateName.toLowerCase().endsWith('.csl')) {
      const cslPath = path.isAbsolute(templateName) ? templateName : path.resolve(options.baseDir, templateName);
      if (!fs.existsSync(cslPath)) {
        throw new Error(`CSL style file not found: '${cslPath}'.`);
      }
      const cslXml = fs.readFileSync(cslPath, 'utf8');
      const customName = `custom:${cslPath}`;
      runtime.plugins.config.get('@csl').styles.add(customName, cslXml);
      templateName = customName;
    } else if (templateName.toLowerCase() === 'harvard') {
      templateName = 'harvard1';
    } else {
      templateName = templateName.toLowerCase();
    }

    return new CitationManager(runtime, citeInstance, templateName, options.onMissingKey);
  }

  hasKey(key: string): boolean {
    return this.entriesByKey.has(key);
  }

  formatParenthetical(items: CitationItemInput[], citedKeys: Set<string>): { html: string; allFound: boolean } {
    const validItems: CitationItemInput[] = [];
    const missing: string[] = [];

    for (const item of items) {
      if (this.entriesByKey.has(item.id)) {
        citedKeys.add(item.id);
        validItems.push(item);
      } else {
        missing.push(item.id);
        this.onMissingKey?.(item.id);
      }
    }

    if (validItems.length === 0) {
      return {
        html: `<span class="citation-missing">[?${missing.join('; ?')}]</span>`,
        allFound: false,
      };
    }

    const entryArg = validItems.map((item) => {
      if (!item.locator && !item.suppressAuthor) {
        return item.id;
      }
      const obj: Record<string, unknown> = { id: item.id };
      if (item.locator) { obj.locator = item.locator; }
      if (item.suppressAuthor) { obj['suppress-author'] = true; }
      return obj;
    });

    let formatted = this.citeInstance.format('citation', {
      template: this.templateName,
      entry: entryArg,
    });

    // Normalize ASCII hyphen ranges in locators (e.g., pp. 10-12 -> pp. 10–12)
    formatted = formatted.replace(/(\d+)-(\d+)/g, '$1\u2013$2');

    if (missing.length > 0) {
      formatted += ` <span class="citation-missing">[?${missing.join('; ?')}]</span>`;
    }
    return { html: formatted, allFound: missing.length === 0 };
  }

  formatNarrative(key: string, citedKeys: Set<string>): string {
    const entry = this.entriesByKey.get(key);
    if (!entry) {
      this.onMissingKey?.(key);
      return `<span class="citation-missing">@${key}?</span>`;
    }
    citedKeys.add(key);

    const parenthetical = this.citeInstance.format('citation', {
      template: this.templateName,
      entry: [key],
    });
    const firstAuthor = entry.author?.[0]?.family || entry.author?.[0]?.literal;
    const year = entry.issued?.['date-parts']?.[0]?.[0];

    if (firstAuthor && year && !/^\[\d+\]$|^\(\d+\)$/.test(parenthetical.trim())) {
      return `${firstAuthor} (${year})`;
    }
    return `${firstAuthor ? firstAuthor + ' ' : ''}${parenthetical}`;
  }

  formatBibliography(citedKeys: Set<string>): string {
    if (citedKeys.size === 0) {
      return '';
    }
    const entries = Array.from(citedKeys)
      .map((k) => this.entriesByKey.get(k))
      .filter((e): e is NonNullable<typeof e> => Boolean(e));
    if (entries.length === 0) {
      return '';
    }
    const subCite = new this.runtime.Cite(entries);
    const body = subCite.format('bibliography', {
      format: 'html',
      template: this.templateName,
    });
    return `<section class="bibliography">\n${body}\n</section>\n`;
  }
}

const CROSSREF_PREFIX_RE = /^(?:fig|tbl|eq|sec):/;
const BRACKET_CITE_RE = /\[([^\]]*?-?@[A-Za-z0-9_:-]+[^\]]*)\]/g;
const NARRATIVE_CITE_RE = /(?<![A-Za-z0-9._%+-])@([A-Za-z0-9_:-]+)/g;

function parseBracketCitationItems(inner: string): CitationItemInput[] | null {
  const parts = inner.split(';');
  const items: CitationItemInput[] = [];

  for (const part of parts) {
    const match = part.trim().match(/^(-?)@([A-Za-z0-9_:-]+)(?:,\s*(.+))?$/);
    if (!match) {
      return null;
    }
    const key = match[2];
    if (CROSSREF_PREFIX_RE.test(key)) {
      return null;
    }
    items.push({
      id: key,
      suppressAuthor: match[1] === '-',
      locator: match[3]?.trim(),
    });
  }
  return items.length > 0 ? items : null;
}

export interface CitationsPluginOptions {
  manager: CitationManager;
  citedKeys?: Set<string>;
  autoAppendBibliography?: boolean;
}

/** Replaces [[BIBLIOGRAPHY]] in assembled book HTML using collected cited keys. */
export function replaceBookBibliographyPlaceholder(
  html: string,
  manager: CitationManager,
  citedKeys: Set<string>,
): string {
  const bibHtml = manager.formatBibliography(citedKeys).trim();
  return html.replace(/\[\[BIBLIOGRAPHY\]\]/g, () => bibHtml);
}

/** Installs citation resolution and [[BIBLIOGRAPHY]] rendering on a MarkdownIt instance. */
export function markdownItCitations(md: MarkdownIt, options: CitationsPluginOptions): void {
  const { manager } = options;
  const citedKeys = options.citedKeys ?? new Set<string>();
  const autoAppend = options.autoAppendBibliography ?? true;

  md.core.ruler.after('inline', 'academic_citations', (state) => {
    let hasExplicitBib = false;

    for (let i = 0; i < state.tokens.length; i++) {
      const tok = state.tokens[i];
      if (tok.type === 'paragraph_open' && state.tokens[i + 1]?.type === 'inline' && state.tokens[i + 2]?.type === 'paragraph_close') {
        if (state.tokens[i + 1].content.trim() === '[[BIBLIOGRAPHY]]') {
          hasExplicitBib = true;
          const bibTok = new state.Token('academic_bibliography_block', '', 0);
          state.tokens.splice(i, 3, bibTok);
          continue;
        }
      }

      if (tok.type !== 'inline' || !tok.children) {
        continue;
      }

      const newChildren: Token[] = [];
      for (const child of tok.children) {
        if (child.type !== 'text' || !child.content.includes('@')) {
          newChildren.push(child);
          continue;
        }

        // Pass A: replace bracketed citations [@key; @key2, pp. 10-12]
        const src = child.content;
        const segments: Array<{ isHtml: boolean; value: string }> = [];
        let cursor = 0;
        BRACKET_CITE_RE.lastIndex = 0;
        let bMatch: RegExpExecArray | null;

        while ((bMatch = BRACKET_CITE_RE.exec(src)) !== null) {
          const parsed = parseBracketCitationItems(bMatch[1]);
          if (!parsed) {
            continue;
          }
          if (bMatch.index > cursor) {
            segments.push({ isHtml: false, value: src.slice(cursor, bMatch.index) });
          }
          const res = manager.formatParenthetical(parsed, citedKeys);
          segments.push({ isHtml: true, value: `<span class="citation">${res.html}</span>` });
          cursor = bMatch.index + bMatch[0].length;
        }
        if (cursor < src.length) {
          segments.push({ isHtml: false, value: src.slice(cursor) });
        }

        // Pass B: replace narrative @key in remaining plain-text segments
        for (const seg of segments) {
          if (seg.isHtml) {
            const htmlTok = new state.Token('citation_html', '', 0);
            htmlTok.content = seg.value;
            newChildren.push(htmlTok);
            continue;
          }

          let nCursor = 0;
          NARRATIVE_CITE_RE.lastIndex = 0;
          let nMatch: RegExpExecArray | null;
          while ((nMatch = NARRATIVE_CITE_RE.exec(seg.value)) !== null) {
            const key = nMatch[1];
            if (CROSSREF_PREFIX_RE.test(key) || !manager.hasKey(key)) {
              continue;
            }
            if (nMatch.index > nCursor) {
              const t = new state.Token('text', '', 0);
              t.content = seg.value.slice(nCursor, nMatch.index);
              newChildren.push(t);
            }
            const htmlTok = new state.Token('citation_html', '', 0);
            htmlTok.content = `<span class="citation">${manager.formatNarrative(key, citedKeys)}</span>`;
            newChildren.push(htmlTok);
            nCursor = nMatch.index + nMatch[0].length;
          }
          if (nCursor < seg.value.length) {
            const t = new state.Token('text', '', 0);
            t.content = seg.value.slice(nCursor);
            newChildren.push(t);
          }
        }
      }
      tok.children = newChildren;
    }

    if (!hasExplicitBib && autoAppend && citedKeys.size > 0) {
      const bibTok = new state.Token('academic_bibliography_block', '', 0);
      state.tokens.push(bibTok);
    }
  });

  md.renderer.rules.citation_html = (tokens, idx) => tokens[idx].content;
  md.renderer.rules.academic_bibliography_block = () => manager.formatBibliography(citedKeys);
}
