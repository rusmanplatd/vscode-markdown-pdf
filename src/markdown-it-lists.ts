// markdown-it plugin and HTML helper for generating [[TOC]], [[LOF]], and [[LOT]]
// navigation lists from an AcademicIndex.
import type MarkdownIt from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';
import { AcademicIndex, inlineTokenText } from './academic-index';

export interface ListsOptions {
  index?: AcademicIndex;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderTocHtml(index: AcademicIndex): string {
  const maxDepth = index.config.tocDepth || 3;
  const entries = index.headings.filter((h) => h.level <= maxDepth);
  if (entries.length === 0) {
    return '<nav class="toc"></nav>\n';
  }
  const items = entries.map((h) => {
    const label = index.config.sectionNumbers && h.numberStr ? `${h.numberStr} ${h.title}` : h.title;
    return `<li class="toc-item toc-level-${h.level}"><a href="#${escapeHtml(h.id)}">${escapeHtml(label)}</a></li>`;
  }).join('\n');
  return `<nav class="toc">\n<ul class="toc-list">\n${items}\n</ul>\n</nav>\n`;
}

export function renderLofHtml(index: AcademicIndex): string {
  if (index.figures.length === 0) {
    return '<nav class="lof"></nav>\n';
  }
  const items = index.figures.map((f) => {
    const label = f.numberStr ? `${f.refText}: ${f.caption}` : f.caption;
    return `<li class="lof-item"><a href="#${escapeHtml(f.id)}">${escapeHtml(label)}</a></li>`;
  }).join('\n');
  return `<nav class="lof">\n<ul class="lof-list">\n${items}\n</ul>\n</nav>\n`;
}

export function renderLotHtml(index: AcademicIndex): string {
  if (index.tables.length === 0) {
    return '<nav class="lot"></nav>\n';
  }
  const items = index.tables.map((t) => {
    const label = t.numberStr ? `${t.refText}: ${t.caption}` : t.caption;
    return `<li class="lot-item"><a href="#${escapeHtml(t.id)}">${escapeHtml(label)}</a></li>`;
  }).join('\n');
  return `<nav class="lot">\n<ul class="lot-list">\n${items}\n</ul>\n</nav>\n`;
}

/** Replaces book-assembler [[TOC]], [[LOF]], and [[LOT]] placeholders in assembled HTML. */
export function replaceBookListPlaceholders(html: string, index: AcademicIndex): string {
  return html
    .replace(/\[\[TOC\]\]/g, () => renderTocHtml(index).trim())
    .replace(/\[\[LOF\]\]/g, () => renderLofHtml(index).trim())
    .replace(/\[\[LOT\]\]/g, () => renderLotHtml(index).trim());
}

/** Installs core rule replacing standalone [[TOC]], [[LOF]], and [[LOT]] paragraphs. */
export function markdownItLists(md: MarkdownIt, options?: ListsOptions): void {
  md.core.ruler.after('academic_crossref', 'academic_lists', (state) => {
    const env = (state.env ?? {}) as { academicIndex?: AcademicIndex };
    const index = options?.index ?? env.academicIndex;
    if (!index) {
      return;
    }

    const outTokens: Token[] = [];
    const tokens = state.tokens;

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.type === 'paragraph_open' && tokens[i + 1]?.type === 'inline' && tokens[i + 2]?.type === 'paragraph_close') {
        const marker = inlineTokenText(tokens[i + 1]).trim();
        if (marker === '[[TOC]]' || marker === '[[LOF]]' || marker === '[[LOT]]') {
          const listTok = new state.Token('academic_list_block', '', 0);
          listTok.meta = { kind: marker, index };
          outTokens.push(listTok);
          i += 2;
          continue;
        }
      }
      outTokens.push(tok);
    }

    state.tokens = outTokens;
  });

  md.renderer.rules.academic_list_block = (tokens, idx) => {
    const { kind, index } = tokens[idx].meta as { kind: string; index: AcademicIndex };
    if (kind === '[[TOC]]') { return renderTocHtml(index); }
    if (kind === '[[LOF]]') { return renderLofHtml(index); }
    if (kind === '[[LOT]]') { return renderLotHtml(index); }
    return '';
  };
}
