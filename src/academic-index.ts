// Pass-1 academic indexer: scans markdown-it tokens (or raw markdown across
// chapters) to assign deterministic heading IDs and compute section, figure,
// table, and equation numbers before Pass-2 cross-reference & list rendering.
import type MarkdownIt from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';
import { githubSlugify } from './markdown-it-named-headers';

export type AcademicNumberingMode = 'chapter' | 'flat' | 'none';

export interface AcademicConfig {
  numbering: AcademicNumberingMode;
  sectionNumbers: boolean;
  tocDepth: number;
}

export interface HeadingEntry {
  id: string;
  level: number;
  title: string;
  numberStr: string;
  chapterIndex: number;
}

export interface NumberedEntry {
  id: string;
  kind: 'fig' | 'tbl' | 'eq';
  numberStr: string;
  caption: string;
  refText: string;
  chapterIndex: number;
}

export interface IndexedLabel {
  id: string;
  kind: 'sec' | 'fig' | 'tbl' | 'eq';
  numberStr: string;
  caption: string;
  refText: string;
  chapterIndex: number;
}

export class AcademicIndex {
  readonly headings: HeadingEntry[] = [];
  readonly figures: NumberedEntry[] = [];
  readonly tables: NumberedEntry[] = [];
  readonly equations: NumberedEntry[] = [];
  readonly labels = new Map<string, IndexedLabel>();
  readonly unresolvedRefs: string[] = [];

  private slugCounts = new Map<string, number>();
  private sectionCounters = [0, 0, 0, 0, 0, 0];
  private chapterHeadingCount = 0;
  private flatFigCount = 0;
  private flatTblCount = 0;
  private flatEqCount = 0;
  private chapterCounters = new Map<number, { fig: number; tbl: number; eq: number }>();

  constructor(readonly config: AcademicConfig) {}

  private getChapterBucket(chapterIndex: number): { fig: number; tbl: number; eq: number } {
    let bucket = this.chapterCounters.get(chapterIndex);
    if (!bucket) {
      bucket = { fig: 0, tbl: 0, eq: 0 };
      this.chapterCounters.set(chapterIndex, bucket);
    }
    return bucket;
  }

  private allocateSlug(base: string): string {
    const existing = this.slugCounts.get(base);
    if (existing !== undefined) {
      const next = existing + 1;
      this.slugCounts.set(base, next);
      return `${base}-${next}`;
    }
    this.slugCounts.set(base, 0);
    return base;
  }

  private nextNumber(kind: 'fig' | 'tbl' | 'eq', chapterIndex: number): string {
    if (this.config.numbering === 'none') {
      return '';
    }
    if (this.config.numbering === 'flat') {
      if (kind === 'fig') { return String(++this.flatFigCount); }
      if (kind === 'tbl') { return String(++this.flatTblCount); }
      return String(++this.flatEqCount);
    }
    const bucket = this.getChapterBucket(chapterIndex);
    bucket[kind] += 1;
    return `${chapterIndex}.${bucket[kind]}`;
  }

  registerHeading(level: number, rawTitle: string, explicitId: string | undefined, chapterIndex: number): HeadingEntry {
    const id = explicitId || this.allocateSlug(githubSlugify(rawTitle));
    let numberStr = '';
    if (this.config.sectionNumbers) {
      const idx = Math.max(0, Math.min(5, level - 1));
      if (idx === 0 && chapterIndex > 0) {
        this.chapterHeadingCount += 1;
        this.sectionCounters[0] = Math.max(chapterIndex, this.chapterHeadingCount);
      } else {
        this.sectionCounters[idx] += 1;
      }
      for (let i = idx + 1; i < 6; i++) {
        this.sectionCounters[i] = 0;
      }
      const parts = this.sectionCounters.slice(0, idx + 1).map((n) => (n === 0 ? 1 : n));
      numberStr = parts.join('.');
    }

    const entry: HeadingEntry = { id, level, title: rawTitle, numberStr, chapterIndex };
    this.headings.push(entry);
    this.labels.set(id, {
      id,
      kind: 'sec',
      numberStr,
      caption: rawTitle,
      refText: numberStr ? `Section ${numberStr}` : rawTitle,
      chapterIndex,
    });
    return entry;
  }

  registerFigure(id: string, caption: string, chapterIndex: number): NumberedEntry {
    const numberStr = this.nextNumber('fig', chapterIndex);
    const refText = numberStr ? `Figure ${numberStr}` : 'Figure';
    const entry: NumberedEntry = { id, kind: 'fig', numberStr, caption, refText, chapterIndex };
    this.figures.push(entry);
    this.labels.set(id, entry);
    return entry;
  }

  registerTable(id: string, caption: string, chapterIndex: number): NumberedEntry {
    const numberStr = this.nextNumber('tbl', chapterIndex);
    const refText = numberStr ? `Table ${numberStr}` : 'Table';
    const entry: NumberedEntry = { id, kind: 'tbl', numberStr, caption, refText, chapterIndex };
    this.tables.push(entry);
    this.labels.set(id, entry);
    return entry;
  }

  registerEquation(id: string, chapterIndex: number): NumberedEntry {
    const numberStr = this.nextNumber('eq', chapterIndex);
    const refText = numberStr ? `Equation (${numberStr})` : 'Equation';
    const entry: NumberedEntry = { id, kind: 'eq', numberStr, caption: '', refText, chapterIndex };
    this.equations.push(entry);
    this.labels.set(id, entry);
    return entry;
  }
}

/** Extracts plain text from an inline token tree. */
export function inlineTokenText(token: Token): string {
  if (token.children && token.children.length > 0) {
    return token.children.map((c) => inlineTokenText(c)).join('');
  }
  if (token.type === 'text' || token.type === 'code_inline' || token.type === 'emoji') {
    return token.content;
  }
  return '';
}

/**
 * Preprocesses equation label syntax (`$$ ... $$ {#eq:id}` and `\label{eq:id}`)
 * into clean math + a trailing HTML/token marker before KaTeX parses it.
 */
export function extractEquationLabel(mathContent: string): { content: string; label?: string } {
  const match = mathContent.match(/\\label\{(eq:[^\s}]+)\}/);
  if (!match) {
    return { content: mathContent };
  }
  const stripped = mathContent.replace(/\\label\{eq:[^\s}]+\}/g, '').trim();
  return { content: stripped, label: match[1] };
}

/**
 * Normalizes `$$ ... $$ {#eq:id}` trailing fence labels so `@vscode/markdown-it-katex`
 * closes the math block cleanly and attaches the label inside the math body.
 */
export function normalizeEquationFenceLabels(src: string): string {
  return src.replace(/^(\$\$[ \t]*)\{#(eq:[^\s}]+)\}[ \t]*$/gm, '\\label{$2}\n$$');
}

const HEADING_ATTR_RE = /\s*\{#((?:sec:)?[A-Za-z0-9_.:-]+)\}\s*$/;
const FIGURE_ATTR_RE = /^\{#(fig:[A-Za-z0-9_.:-]+)\}\s*$/;
const TABLE_CAPTION_RE = /^(?:Table)?:\s*(.+?)\s*\{#(tbl:[A-Za-z0-9_.:-]+)\}\s*$/i;

/**
 * Runs Pass-1 indexing over a MarkdownIt token stream for a single document or chapter.
 */
export function indexTokens(
  tokens: Token[],
  index: AcademicIndex,
  chapterIndex = 1,
): void {
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];

    // 1. Headings
    if (tok.type === 'heading_open' && tokens[i + 1]?.type === 'inline') {
      const level = Number(tok.tag.slice(1)) || 1;
      const inline = tokens[i + 1];
      let rawTitle = inlineTokenText(inline);
      let explicitId: string | undefined;
      const attrMatch = rawTitle.match(HEADING_ATTR_RE);
      if (attrMatch) {
        explicitId = attrMatch[1];
        rawTitle = rawTitle.slice(0, attrMatch.index).trim();
      }
      index.registerHeading(level, rawTitle, explicitId, chapterIndex);
      continue;
    }

    // 2. Figures: paragraph containing an image token followed by {#fig:id}
    if (tok.type === 'paragraph_open' && tokens[i + 1]?.type === 'inline' && tokens[i + 2]?.type === 'paragraph_close') {
      const inline = tokens[i + 1];
      const children = inline.children ?? [];
      if (children.length === 2 && children[0].type === 'image' && children[1].type === 'text') {
        const figMatch = children[1].content.trim().match(FIGURE_ATTR_RE);
        if (figMatch) {
          const caption = inlineTokenText(children[0]);
          index.registerFigure(figMatch[1], caption, chapterIndex);
          continue;
        }
      }

      // 3. Table captions: `: Caption {#tbl:id}` or `Table: Caption {#tbl:id}`
      const text = inlineTokenText(inline).trim();
      const tblMatch = text.match(TABLE_CAPTION_RE);
      if (tblMatch) {
        index.registerTable(tblMatch[2], tblMatch[1].trim(), chapterIndex);
        continue;
      }
    }

    // 4. Display equations: math_block or math_inline with markup '\\['
    if (tok.type === 'math_block') {
      const { label } = extractEquationLabel(tok.content);
      if (label) {
        index.registerEquation(label, chapterIndex);
      }
      continue;
    }
    if (tok.type === 'inline' && tok.children) {
      for (const child of tok.children) {
        if (child.type === 'math_inline' && child.markup === '\\[') {
          const { label } = extractEquationLabel(child.content);
          if (label) {
            index.registerEquation(label, chapterIndex);
          }
        }
      }
    }
  }
}

/**
 * Convenience helper to parse a Markdown string with a configured MarkdownIt
 * instance and index it into `index` in Pass 1.
 */
export function indexMarkdownSource(
  md: MarkdownIt,
  src: string,
  index: AcademicIndex,
  chapterIndex = 1,
): void {
  const normalized = normalizeEquationFenceLabels(src);
  const tokens = md.parse(normalized, {});
  indexTokens(tokens, index, chapterIndex);
}
