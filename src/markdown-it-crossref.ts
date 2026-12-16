// Pass-2 markdown-it plugin: resolves @fig:, @tbl:, @eq:, and @sec: cross-references,
// assigns heading IDs/numbers, and renders <figure>/<figcaption>, table <caption>,
// and numbered <div class="equation"> blocks from an AcademicIndex.
import type MarkdownIt from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';
import {
  AcademicConfig,
  AcademicIndex,
  extractEquationLabel,
  indexTokens,
  inlineTokenText,
  normalizeEquationFenceLabels,
} from './academic-index';

export interface CrossrefOptions {
  /** Pre-populated index (for multi-chapter books). If omitted, Pass 1 runs per document. */
  index?: AcademicIndex;
  config?: AcademicConfig;
  chapterIndex?: number;
  onUnresolvedRef?: (labelId: string) => void;
}

const HEADING_ATTR_TAIL_RE = /\s*\{#(?:sec:)?[A-Za-z0-9_.:-]+\}\s*$/;
const FIGURE_ATTR_RE = /^\{#(fig:[A-Za-z0-9_.:-]+)\}\s*$/;
const TABLE_CAPTION_RE = /^(?:Table)?:\s*(.+?)\s*\{#(tbl:[A-Za-z0-9_.:-]+)\}\s*$/i;
const CROSSREF_RE = /@((?:fig|tbl|eq|sec):[A-Za-z0-9_-]+(?:[.:][A-Za-z0-9_-]+)*)/g;

function stripHeadingAttrFromChildren(children: Token[]): void {
  for (let i = children.length - 1; i >= 0; i--) {
    const child = children[i];
    if (child.type === 'text') {
      const cleaned = child.content.replace(HEADING_ATTR_TAIL_RE, '');
      if (cleaned !== child.content) {
        child.content = cleaned;
        return;
      }
      if (child.content.trim() === '') {
        continue;
      }
      return;
    }
  }
}

function replaceCrossRefsInInline(
  inlineToken: Token,
  index: AcademicIndex,
  TokenCtor: new (type: string, tag: string, nesting: 1 | 0 | -1) => Token,
  onUnresolvedRef?: (labelId: string) => void,
): void {
  if (!inlineToken.children || inlineToken.children.length === 0) {
    return;
  }
  const newChildren: Token[] = [];

  for (const child of inlineToken.children) {
    if (child.type !== 'text' || !child.content.includes('@')) {
      newChildren.push(child);
      continue;
    }

    const src = child.content;
    CROSSREF_RE.lastIndex = 0;
    let lastPos = 0;
    let match: RegExpExecArray | null;
    let matchedAny = false;

    while ((match = CROSSREF_RE.exec(src)) !== null) {
      matchedAny = true;
      if (match.index > lastPos) {
        const txt = new TokenCtor('text', '', 0);
        txt.content = src.slice(lastPos, match.index);
        newChildren.push(txt);
      }

      const labelId = match[1];
      const entry = index.labels.get(labelId);
      if (entry) {
        const aOpen = new TokenCtor('link_open', 'a', 1);
        aOpen.attrSet('href', `#${entry.id}`);
        aOpen.attrSet('class', 'crossref');
        const aText = new TokenCtor('text', '', 0);
        aText.content = entry.refText;
        const aClose = new TokenCtor('link_close', 'a', -1);
        newChildren.push(aOpen, aText, aClose);
      } else {
        index.unresolvedRefs.push(labelId);
        onUnresolvedRef?.(labelId);
        const spanOpen = new TokenCtor('crossref_unresolved_open', 'span', 1);
        spanOpen.attrSet('class', 'crossref-unresolved');
        const spanText = new TokenCtor('text', '', 0);
        spanText.content = `??${labelId}`;
        const spanClose = new TokenCtor('crossref_unresolved_close', 'span', -1);
        newChildren.push(spanOpen, spanText, spanClose);
      }

      lastPos = match.index + match[0].length;
    }

    if (!matchedAny) {
      newChildren.push(child);
    } else if (lastPos < src.length) {
      const tail = new TokenCtor('text', '', 0);
      tail.content = src.slice(lastPos);
      newChildren.push(tail);
    }
  }

  inlineToken.children = newChildren;
}

/** Installs Pass-2 cross-reference, figure/table caption, and equation numbering rules. */
export function markdownItCrossref(md: MarkdownIt, options?: CrossrefOptions): void {
  const defaultConfig: AcademicConfig = options?.config ?? {
    numbering: 'chapter',
    sectionNumbers: false,
    tocDepth: 3,
  };
  const chapterIndex = options?.chapterIndex ?? 1;

  md.core.ruler.before('normalize', 'academic_normalize_eq', (state) => {
    state.src = normalizeEquationFenceLabels(state.src);
  });

  md.core.ruler.after('inline', 'academic_crossref', (state) => {
    const index = options?.index ?? new AcademicIndex(defaultConfig);
    if (!options?.index) {
      indexTokens(state.tokens, index, chapterIndex);
    }
    // Expose index on env for downstream list generators (TOC/LOF/LOT)
    const env = (state.env ?? {}) as { academicIndex?: AcademicIndex };
    env.academicIndex = index;

    let headingCursor = 0;
    const baseHeadingStart = options?.index
      ? index.headings.findIndex((h) => h.chapterIndex === chapterIndex)
      : 0;
    if (baseHeadingStart > 0) {
      headingCursor = baseHeadingStart;
    }

    const outTokens: Token[] = [];
    const tokens = state.tokens;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];

      // 1. Headings: assign Pass-1 ID, strip {#sec:id}, prepend section number if enabled
      if (tok.type === 'heading_open' && tokens[i + 1]?.type === 'inline') {
        const inline = tokens[i + 1];
        if (inline.children) {
          stripHeadingAttrFromChildren(inline.children);
        }
        const entry = index.headings[headingCursor++];
        if (entry) {
          tok.attrSet('id', entry.id);
          if (index.config.sectionNumbers && entry.numberStr && inline.children) {
            const numOpen = new state.Token('sec_num_open', 'span', 1);
            numOpen.attrSet('class', 'section-number');
            const numText = new state.Token('text', '', 0);
            numText.content = `${entry.numberStr} `;
            const numClose = new state.Token('sec_num_close', 'span', -1);
            inline.children.unshift(numOpen, numText, numClose);
          }
        }
        replaceCrossRefsInInline(inline, index, state.Token, options?.onUnresolvedRef);
        outTokens.push(tok);
        continue;
      }

      // 2. Figures: <p><img ...>{#fig:id}</p> -> <figure id="fig:id"><img ...><figcaption>...</figcaption></figure>
      if (tok.type === 'paragraph_open' && tokens[i + 1]?.type === 'inline' && tokens[i + 2]?.type === 'paragraph_close') {
        const inline = tokens[i + 1];
        const children = inline.children ?? [];
        if (children.length === 2 && children[0].type === 'image' && children[1].type === 'text') {
          const figMatch = children[1].content.trim().match(FIGURE_ATTR_RE);
          if (figMatch) {
            const figId = figMatch[1];
            const entry = index.labels.get(figId);
            const caption = inlineTokenText(children[0]);

            const figOpen = new state.Token('figure_open', 'figure', 1);
            figOpen.attrSet('id', figId);
            const imgInline = new state.Token('inline', '', 0);
            imgInline.children = [children[0]];
            const capOpen = new state.Token('figcaption_open', 'figcaption', 1);
            const capText = new state.Token('text', '', 0);
            capText.content = entry?.numberStr ? `${entry.refText}: ${caption}` : caption;
            const capClose = new state.Token('figcaption_close', 'figcaption', -1);
            const figClose = new state.Token('figure_close', 'figure', -1);

            outTokens.push(figOpen, imgInline, capOpen, capText, capClose, figClose);
            i += 2;
            continue;
          }
        }

        // 3. Table caption paragraph: `: Caption {#tbl:id}` or `Table: Caption {#tbl:id}`
        const pText = inlineTokenText(inline).trim();
        const tblMatch = pText.match(TABLE_CAPTION_RE);
        if (tblMatch) {
          const tblId = tblMatch[2];
          const caption = tblMatch[1].trim();
          const entry = index.labels.get(tblId);
          const captionText = entry?.numberStr ? `${entry.refText}: ${caption}` : caption;

          // Case A: caption immediately precedes table_open
          if (tokens[i + 3]?.type === 'table_open') {
            const tblOpen = tokens[i + 3];
            tblOpen.attrSet('id', tblId);
            const capOpen = new state.Token('caption_open', 'caption', 1);
            const capTxt = new state.Token('text', '', 0);
            capTxt.content = captionText;
            const capClose = new state.Token('caption_close', 'caption', -1);
            outTokens.push(tblOpen, capOpen, capTxt, capClose);
            i += 3;
            continue;
          }

          // Case B: caption immediately follows table_close (already emitted into outTokens)
          const lastOut = outTokens[outTokens.length - 1];
          if (lastOut?.type === 'table_close') {
            let tblOpenIdx = outTokens.length - 1;
            while (tblOpenIdx >= 0 && outTokens[tblOpenIdx].type !== 'table_open') {
              tblOpenIdx--;
            }
            if (tblOpenIdx >= 0) {
              outTokens[tblOpenIdx].attrSet('id', tblId);
              const capOpen = new state.Token('caption_open', 'caption', 1);
              const capTxt = new state.Token('text', '', 0);
              capTxt.content = captionText;
              const capClose = new state.Token('caption_close', 'caption', -1);
              outTokens.splice(tblOpenIdx + 1, 0, capOpen, capTxt, capClose);
              i += 2;
              continue;
            }
          }
        }
      }

      // 4. Display equations: strip \label{eq:id} and tag token.meta.eqEntry
      if (tok.type === 'math_block') {
        const { content, label } = extractEquationLabel(tok.content);
        if (label) {
          tok.content = content;
          tok.meta = { ...(tok.meta ?? {}), eqEntry: index.labels.get(label) };
        }
        outTokens.push(tok);
        continue;
      }

      if (tok.type === 'inline') {
        if (tok.children) {
          for (const child of tok.children) {
            if (child.type === 'math_inline' && child.markup === '\\[') {
              const { content, label } = extractEquationLabel(child.content);
              if (label) {
                child.content = content;
                child.meta = { ...(child.meta ?? {}), eqEntry: index.labels.get(label) };
              }
            }
          }
        }
        replaceCrossRefsInInline(tok, index, state.Token, options?.onUnresolvedRef);
      }

      outTokens.push(tok);
    }

    state.tokens = outTokens;
  });

  // Wrap math_block / display math_inline with <div id="eq:..." class="equation"> when labeled
  const origMathBlock = md.renderer.rules.math_block;
  if (origMathBlock) {
    md.renderer.rules.math_block = function (tokens, idx, renderOptions, env, self) {
      const eqEntry = tokens[idx].meta?.eqEntry as { id: string; numberStr: string } | undefined;
      const rendered = origMathBlock.call(this, tokens, idx, renderOptions, env, self);
      if (!eqEntry) {
        return rendered;
      }
      const numHtml = eqEntry.numberStr ? `<span class="eq-number">(${eqEntry.numberStr})</span>` : '';
      return `<div id="${md.utils.escapeHtml(eqEntry.id)}" class="equation"><span class="eq-body">${rendered}</span>${numHtml}</div>\n`;
    };
  }

  const origMathInline = md.renderer.rules.math_inline;
  if (origMathInline) {
    md.renderer.rules.math_inline = function (tokens, idx, renderOptions, env, self) {
      const eqEntry = tokens[idx].meta?.eqEntry as { id: string; numberStr: string } | undefined;
      const rendered = origMathInline.call(this, tokens, idx, renderOptions, env, self);
      if (!eqEntry) {
        return rendered;
      }
      const numHtml = eqEntry.numberStr ? `<span class="eq-number">(${eqEntry.numberStr})</span>` : '';
      return `<div id="${md.utils.escapeHtml(eqEntry.id)}" class="equation"><span class="eq-body">${rendered}</span>${numHtml}</div>`;
    };
  }
}
