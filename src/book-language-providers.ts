// Pure query functions for @fig:/@tbl:/@eq:/@sec: cross-reference and
// @citeKey bibliography IntelliSense (completions, hover preview, go-to-definition).
import path from 'path';
import { BookWorkspaceIndex } from './book-workspace-index';
import { findCodeRegions, isOffsetInCodeRegion } from './code-regions';

export interface CompletionSuggestion {
  label: string;
  insertText: string;
  detail: string;
  documentation?: string;
  kind: 'reference' | 'citation';
}

export interface TargetLocation {
  filePath: string;
  line: number;
  character: number;
}

/** Returns completion suggestions for cross-references or BibTeX keys at `offset`. */
export function queryCompletions(
  index: BookWorkspaceIndex,
  docText: string,
  offset: number,
): CompletionSuggestion[] {
  const regions = findCodeRegions(docText);
  if (isOffsetInCodeRegion(offset, regions)) {
    return [];
  }

  const lineStart = docText.lastIndexOf('\n', Math.max(0, offset - 1)) + 1;
  const linePrefix = docText.slice(lineStart, offset);

  // 1. Cross-reference prefix: @fig:, @tbl:, @eq:, @sec:
  const refMatch = linePrefix.match(/@((?:fig|tbl|eq|sec):[A-Za-z0-9_.:-]*)$/);
  if (refMatch) {
    const typedPrefix = refMatch[1];
    const kindPrefix = typedPrefix.slice(0, typedPrefix.indexOf(':') + 1);
    return index
      .getAllLabels()
      .filter((lbl) => lbl.id.startsWith(kindPrefix) && lbl.id.startsWith(typedPrefix))
      .map((lbl) => ({
        label: lbl.id,
        insertText: lbl.id,
        detail: lbl.caption ? `${lbl.refText}: ${lbl.caption}` : lbl.refText,
        documentation: `${path.basename(lbl.filePath)}:${lbl.line + 1}`,
        kind: 'reference' as const,
      }));
  }

  // 2. Citation prefix: [@... or @... (when bibliography entries exist)
  const citeMatch = linePrefix.match(/(?:\[[^\]]*?|(?<![A-Za-z0-9._%+-]))@([A-Za-z0-9_:-]*)$/);
  if (citeMatch) {
    const bibEntries = index.getAllBibEntries();
    if (bibEntries.length === 0) {
      return [];
    }
    const typed = citeMatch[1].toLowerCase();
    return bibEntries
      .filter((e) => e.key.toLowerCase().startsWith(typed))
      .map((e) => ({
        label: e.key,
        insertText: e.key,
        detail: [e.author, e.year ? `(${e.year})` : ''].filter(Boolean).join(' '),
        documentation: e.title || undefined,
        kind: 'citation' as const,
      }));
  }

  return [];
}

function extractTokenAtOffset(docText: string, offset: number): string | null {
  const isWordChar = (ch: string): boolean => /[A-Za-z0-9_.:@-]/.test(ch);
  let start = offset;
  while (start > 0 && isWordChar(docText[start - 1])) {
    start--;
  }
  let end = offset;
  while (end < docText.length && isWordChar(docText[end])) {
    end++;
  }
  const token = docText.slice(start, end).replace(/[.,;:!?]+$/, '');
  return token.startsWith('@') ? token.slice(1) : null;
}

/** Returns Markdown hover text for a cross-reference or citation key at `offset`. */
export function queryHover(
  index: BookWorkspaceIndex,
  docText: string,
  offset: number,
): string | null {
  const regions = findCodeRegions(docText);
  if (isOffsetInCodeRegion(offset, regions)) {
    return null;
  }
  const key = extractTokenAtOffset(docText, offset);
  if (!key) {
    return null;
  }

  const lbl = index.findLabel(key);
  if (lbl) {
    const body = lbl.caption ? `**${lbl.refText}**: ${lbl.caption}` : `**${lbl.refText}**`;
    return `${body}\n\n_${path.basename(lbl.filePath)}:${lbl.line + 1}_`;
  }

  const bib = index.findBibEntry(key);
  if (bib) {
    const meta = [bib.author, bib.year ? `(${bib.year})` : ''].filter(Boolean).join(' ');
    return `**@${bib.key}** — ${meta}${bib.title ? `\n\n*${bib.title}*` : ''}`;
  }

  return null;
}

/** Returns the target file and line/character for Go-to-Definition at `offset`. */
export function queryDefinition(
  index: BookWorkspaceIndex,
  docText: string,
  offset: number,
): TargetLocation | null {
  const regions = findCodeRegions(docText);
  if (isOffsetInCodeRegion(offset, regions)) {
    return null;
  }
  const key = extractTokenAtOffset(docText, offset);
  if (!key) {
    return null;
  }

  const lbl = index.findLabel(key);
  if (lbl) {
    return { filePath: lbl.filePath, line: lbl.line, character: lbl.character };
  }

  const bib = index.findBibEntry(key);
  if (bib) {
    return { filePath: bib.filePath, line: bib.line, character: bib.character };
  }

  return null;
}
