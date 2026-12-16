// markdown-it plugin for reference footnotes ([^id] / [^id]: ...) and
// inline footnotes (^[...]), supporting both 'endnote' and 'paged' output modes.
import type MarkdownIt from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';

export type FootnoteMode = 'endnote' | 'paged';

export interface FootnotesOptions {
  mode?: FootnoteMode;
  idPrefix?: string;
}

interface FootnoteDef {
  label: string;
  tokens: Token[];
}

interface FootnoteEnv {
  footnotes?: {
    defs?: Record<string, FootnoteDef>;
    list?: Array<{ label: string; id: number; tokens: Token[] }>;
  };
}

function renderFootnoteTokens(md: MarkdownIt, tokens: Token[], env: unknown): string {
  return md.renderer.render(tokens, md.options, env);
}

/** Installs reference and inline footnote parsing and rendering on a MarkdownIt instance. */
export function markdownItFootnotes(md: MarkdownIt, options?: FootnotesOptions): void {
  const mode: FootnoteMode = options?.mode ?? 'endnote';
  const idPrefix = options?.idPrefix ?? '';

  // Block rule: parse [^label]: definition (including indented continuation lines)
  md.block.ruler.before('reference', 'footnote_def', (state, startLine, endLine, silent) => {
    const startPos = state.bMarks[startLine] + state.tShift[startLine];
    const maxPos = state.eMarks[startLine];
    if (startPos + 4 > maxPos) {
      return false;
    }
    if (state.src.charCodeAt(startPos) !== 0x5b /* [ */) {
      return false;
    }
    if (state.src.charCodeAt(startPos + 1) !== 0x5e /* ^ */) {
      return false;
    }

    const lineText = state.src.slice(startPos, maxPos);
    const match = lineText.match(/^\[\^([^\s\]]+)\]:[ \t]*(.*)$/);
    if (!match) {
      return false;
    }
    if (silent) {
      return true;
    }

    const label = match[1];
    const bodyLines: string[] = [match[2]];
    let nextLine = startLine + 1;

    while (nextLine < endLine) {
      const lineStart = state.bMarks[nextLine];
      const lineEnd = state.eMarks[nextLine];
      const indent = state.sCount[nextLine] - state.blkIndent;

      if (state.isEmpty(nextLine)) {
        // Peek ahead: keep blank line only if followed by an indented continuation line
        let peek = nextLine + 1;
        while (peek < endLine && state.isEmpty(peek)) {
          peek++;
        }
        if (peek < endLine && state.sCount[peek] - state.blkIndent >= 2) {
          bodyLines.push('');
          nextLine++;
          continue;
        }
        break;
      }

      if (indent >= 2) {
        const contentOffset = Math.min(state.bMarks[nextLine] + state.blkIndent + 2, lineEnd);
        const raw = state.src.slice(lineStart, lineEnd).replace(/^(?: {2,4}|\t)/, '');
        void contentOffset;
        bodyLines.push(raw);
        nextLine++;
      } else {
        break;
      }
    }

    const env = (state.env ?? {}) as FootnoteEnv;
    env.footnotes ??= {};
    env.footnotes.defs ??= {};

    const tokens: Token[] = [];
    state.md.block.parse(bodyLines.join('\n'), state.md, state.env, tokens);
    for (const tok of tokens) {
      if (tok.type === 'inline') {
        tok.children = [];
        state.md.inline.parse(tok.content, state.md, state.env, tok.children);
      }
    }
    env.footnotes.defs[label] = { label, tokens };

    state.line = nextLine;
    return true;
  }, { alt: ['paragraph', 'reference'] });

  // Inline rule: parse [^label] reference
  md.inline.ruler.after('image', 'footnote_ref', (state, silent) => {
    const start = state.pos;
    if (start + 3 >= state.posMax) {
      return false;
    }
    if (state.src.charCodeAt(start) !== 0x5b || state.src.charCodeAt(start + 1) !== 0x5e) {
      return false;
    }
    const closeIdx = state.src.indexOf(']', start + 2);
    if (closeIdx === -1) {
      return false;
    }
    const label = state.src.slice(start + 2, closeIdx);
    if (!label || /\s/.test(label)) {
      return false;
    }
    // Do not consume [^label]: definitions if encountered inline
    if (state.src.charCodeAt(closeIdx + 1) === 0x3a /* : */) {
      return false;
    }

    const env = (state.env ?? {}) as FootnoteEnv;
    if (!env.footnotes?.defs?.[label]) {
      return false;
    }

    if (!silent) {
      env.footnotes.list ??= [];
      const existing = env.footnotes.list.find((item) => item.label === label);
      let id: number;
      if (existing) {
        id = existing.id;
      } else {
        id = env.footnotes.list.length + 1;
        env.footnotes.list.push({ label, id, tokens: env.footnotes.defs[label].tokens });
      }
      const token = state.push('footnote_ref', '', 0);
      token.meta = { id, label };
    }

    state.pos = closeIdx + 1;
    return true;
  });

  // Inline rule: parse ^[inline footnote]
  md.inline.ruler.after('footnote_ref', 'footnote_inline', (state, silent) => {
    const start = state.pos;
    if (start + 2 >= state.posMax) {
      return false;
    }
    if (state.src.charCodeAt(start) !== 0x5e /* ^ */ || state.src.charCodeAt(start + 1) !== 0x5b /* [ */) {
      return false;
    }

    let depth = 1;
    let pos = start + 2;
    while (pos < state.posMax && depth > 0) {
      const ch = state.src.charCodeAt(pos);
      if (ch === 0x5c /* \ */) {
        pos += 2;
        continue;
      }
      if (ch === 0x5b) {
        depth++;
      } else if (ch === 0x5d) {
        depth--;
        if (depth === 0) {
          break;
        }
      }
      pos++;
    }
    if (depth !== 0) {
      return false;
    }

    if (!silent) {
      const content = state.src.slice(start + 2, pos);
      const env = (state.env ?? {}) as FootnoteEnv;
      env.footnotes ??= {};
      env.footnotes.list ??= [];
      const id = env.footnotes.list.length + 1;
      const tokens: Token[] = [];
      state.md.inline.parse(content, state.md, state.env, tokens);
      const pOpen = new state.Token('paragraph_open', 'p', 1);
      const inline = new state.Token('inline', '', 0);
      inline.children = tokens;
      const pClose = new state.Token('paragraph_close', 'p', -1);
      const wrapped = [pOpen, inline, pClose];
      env.footnotes.list.push({ label: `inline-${id}`, id, tokens: wrapped });

      const token = state.push('footnote_ref', '', 0);
      token.meta = { id, label: `inline-${id}`, inlineTokens: wrapped };
    }

    state.pos = pos + 1;
    return true;
  });

  // Core rule: append footnote_block token in endnote mode
  md.core.ruler.after('inline', 'footnote_tail', (state) => {
    const env = (state.env ?? {}) as FootnoteEnv;
    const list = env.footnotes?.list;
    if (!list || list.length === 0 || mode === 'paged') {
      return;
    }
    const token = new state.Token('footnote_block', '', 0);
    token.meta = { list };
    state.tokens.push(token);
  });

  md.renderer.rules.footnote_ref = (tokens, idx, _opts, env) => {
    const { id, label, inlineTokens } = tokens[idx].meta as { id: number; label: string; inlineTokens?: Token[] };
    const fnEnv = (env ?? {}) as FootnoteEnv;
    const defTokens = inlineTokens ?? fnEnv.footnotes?.list?.find((item) => item.id === id)?.tokens ?? [];

    if (mode === 'paged') {
      const innerHtml = md.renderer.renderInline(
        defTokens.flatMap((t) => (t.type === 'inline' && t.children ? t.children : [])),
        md.options,
        env,
      );
      return `<span class="footnote" data-footnote-label="${md.utils.escapeHtml(label)}">${innerHtml}</span>`;
    }

    const domId = `${idPrefix}fn-${id}`;
    const refId = `${idPrefix}fnref-${id}`;
    return `<sup class="footnote-ref"><a href="#${domId}" id="${refId}">[${id}]</a></sup>`;
  };

  md.renderer.rules.footnote_block = (tokens, idx, _opts, env) => {
    const list = tokens[idx].meta.list as Array<{ label: string; id: number; tokens: Token[] }>;
    if (!list || list.length === 0) {
      return '';
    }
    const items = list.map((item) => {
      const domId = `${idPrefix}fn-${item.id}`;
      const refId = `${idPrefix}fnref-${item.id}`;
      let bodyHtml = renderFootnoteTokens(md, item.tokens, env).trim();
      const backref = ` <a href="#${refId}" class="footnote-backref">&#8617;</a>`;
      if (bodyHtml.endsWith('</p>')) {
        bodyHtml = bodyHtml.slice(0, -4) + backref + '</p>';
      } else {
        bodyHtml += backref;
      }
      return `<li id="${domId}" class="footnote-item">${bodyHtml}</li>`;
    }).join('\n');

    return `<section class="footnotes">\n<hr class="footnotes-sep">\n<ol class="footnotes-list">\n${items}\n</ol>\n</section>\n`;
  };
}
