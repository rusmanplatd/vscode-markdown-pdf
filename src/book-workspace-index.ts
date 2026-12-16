// Pure-TypeScript incremental workspace book index: tracks chapter labels with
// (line, character) locations, word counts, and .bib entries for authoring UX.
import fs from 'fs';
import path from 'path';
import { BookManifest, loadBookManifest, RESERVED_SECTION_TOKENS } from './book-manifest';
import { findCodeRegions, isOffsetInCodeRegion, offsetToPosition } from './code-regions';
import { parseFrontMatter } from './utils';

export interface IndexedLabelLocation {
  id: string;
  kind: 'sec' | 'fig' | 'tbl' | 'eq';
  caption: string;
  refText: string;
  filePath: string;
  line: number;
  character: number;
  length: number;
  chapterIndex: number;
}

export interface ChapterIndexEntry {
  filePath: string;
  chapterIndex: number;
  wordCount: number;
  labels: IndexedLabelLocation[];
}

export interface BibEntryLocation {
  key: string;
  entryType: string;
  author: string;
  year: string;
  title: string;
  filePath: string;
  line: number;
  character: number;
}

/** Counts prose words outside front matter and fenced/inline code regions. */
export function countMarkdownWords(src: string): number {
  const { content } = parseFrontMatter(src);
  const regions = findCodeRegions(content);
  let prose = '';
  let pos = 0;
  for (const region of regions) {
    if (region.start > pos) {
      prose += content.slice(pos, region.start) + ' ';
    }
    pos = region.end;
  }
  if (pos < content.length) {
    prose += content.slice(pos);
  }
  const stripped = prose
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\{#[^}]+\}/g, ' ')
    .replace(/[#>*_`~|-]/g, ' ')
    .trim();
  if (!stripped) {
    return 0;
  }
  return stripped.split(/\s+/).filter(Boolean).length;
}

/** Extracts labeled figures, tables, equations, and headings with exact source positions. */
export function scanMarkdownLabels(
  src: string,
  filePath: string,
  chapterIndex: number,
): IndexedLabelLocation[] {
  const regions = findCodeRegions(src);
  const labels: IndexedLabelLocation[] = [];

  const headingRe = /^(#{1,6})[ \t]+(.+?)(?:[ \t]*\{#((?:sec:)?[A-Za-z0-9_.:-]+)\})?[ \t]*$/gm;
  let m: RegExpExecArray | null;
  while ((m = headingRe.exec(src)) !== null) {
    if (isOffsetInCodeRegion(m.index, regions)) {
      continue;
    }
    const id = m[3];
    if (id) {
      const pos = offsetToPosition(src, m.index);
      labels.push({
        id,
        kind: 'sec',
        caption: m[2].trim(),
        refText: `Section ${chapterIndex}`,
        filePath,
        line: pos.line,
        character: pos.character,
        length: m[0].length,
        chapterIndex,
      });
    }
  }

  const figRe = /!\[([^\]]*)\]\([^)]+\)\s*\{#(fig:[A-Za-z0-9_.:-]+)\}/g;
  while ((m = figRe.exec(src)) !== null) {
    if (isOffsetInCodeRegion(m.index, regions)) {
      continue;
    }
    const pos = offsetToPosition(src, m.index);
    labels.push({
      id: m[2],
      kind: 'fig',
      caption: m[1].trim(),
      refText: 'Figure',
      filePath,
      line: pos.line,
      character: pos.character,
      length: m[0].length,
      chapterIndex,
    });
  }

  const tblRe = /^(?:Table)?:\s*(.+?)\s*\{#(tbl:[A-Za-z0-9_.:-]+)\}\s*$/gim;
  while ((m = tblRe.exec(src)) !== null) {
    if (isOffsetInCodeRegion(m.index, regions)) {
      continue;
    }
    const pos = offsetToPosition(src, m.index);
    labels.push({
      id: m[2],
      kind: 'tbl',
      caption: m[1].trim(),
      refText: 'Table',
      filePath,
      line: pos.line,
      character: pos.character,
      length: m[0].length,
      chapterIndex,
    });
  }

  const eqRe = /\\label\{(eq:[^\s}]+)\}|\{#(eq:[^\s}]+)\}/g;
  while ((m = eqRe.exec(src)) !== null) {
    if (isOffsetInCodeRegion(m.index, regions)) {
      continue;
    }
    const id = m[1] || m[2];
    const pos = offsetToPosition(src, m.index);
    labels.push({
      id,
      kind: 'eq',
      caption: '',
      refText: 'Equation',
      filePath,
      line: pos.line,
      character: pos.character,
      length: m[0].length,
      chapterIndex,
    });
  }

  labels.sort((a, b) => a.line - b.line || a.character - b.character);
  return labels;
}

function extractBibField(block: string, fieldName: string): string {
  const re = new RegExp(`\\b${fieldName}\\s*=\\s*(?:\\{([^{}]*(?:\\{[^{}]*\\}[^{}]*)*)\\}|"([^"]*)")`, 'i');
  const m = block.match(re);
  return (m?.[1] ?? m?.[2] ?? '').replace(/\s+/g, ' ').trim();
}

/** Scans a .bib file for entry keys, basic metadata, and exact source line numbers. */
export function scanBibFile(content: string, filePath: string): BibEntryLocation[] {
  const entries: BibEntryLocation[] = [];
  const headerRe = /^@([A-Za-z]+)\s*\{\s*([^,\s]+)\s*,/gm;
  const matches: Array<{ type: string; key: string; index: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = headerRe.exec(content)) !== null) {
    if (m[1].toLowerCase() === 'comment' || m[1].toLowerCase() === 'preamble' || m[1].toLowerCase() === 'string') {
      continue;
    }
    matches.push({ type: m[1], key: m[2], index: m.index });
  }

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].index : content.length;
    const block = content.slice(cur.index, nextStart);
    const pos = offsetToPosition(content, cur.index);
    entries.push({
      key: cur.key,
      entryType: cur.type.toLowerCase(),
      author: extractBibField(block, 'author'),
      year: extractBibField(block, 'year'),
      title: extractBibField(block, 'title'),
      filePath,
      line: pos.line,
      character: pos.character,
    });
  }

  return entries;
}

export class BookWorkspaceIndex {
  manifest: BookManifest | null = null;
  private chapters = new Map<string, ChapterIndexEntry>();
  private orderedFiles: string[] = [];
  private bibEntriesByFile = new Map<string, BibEntryLocation[]>();

  loadFromManifest(manifestPath: string): BookManifest {
    const manifest = loadBookManifest(manifestPath);
    this.manifest = manifest;
    this.chapters.clear();
    this.orderedFiles = [];
    this.bibEntriesByFile.clear();

    const indexFile = (relPath: string, chapterIndex: number): void => {
      if (RESERVED_SECTION_TOKENS.has(relPath)) {
        return;
      }
      const absPath = path.resolve(manifest.bookRoot, relPath);
      this.orderedFiles.push(absPath);
      if (fs.existsSync(absPath)) {
        const content = fs.readFileSync(absPath, 'utf8');
        this.updateFile(absPath, content, chapterIndex);
      }
    };

    for (const f of manifest.sections.frontmatter) {
      indexFile(f, 0);
    }
    let chIdx = 0;
    for (const entry of manifest.sections.mainmatter) {
      const list = typeof entry === 'string' ? [entry] : entry.chapters;
      for (const ch of list) {
        chIdx += 1;
        indexFile(ch, chIdx);
      }
    }
    for (const b of manifest.sections.backmatter) {
      indexFile(b, 0);
    }

    for (const bibPath of manifest.academic?.bibliography ?? []) {
      if (fs.existsSync(bibPath)) {
        this.updateBibFile(bibPath, fs.readFileSync(bibPath, 'utf8'));
      }
    }

    this.rebuildNumbering();
    return manifest;
  }

  updateFile(filePath: string, content: string, explicitChapterIndex?: number): void {
    const resolved = path.resolve(filePath);
    const existing = this.chapters.get(resolved);
    const chapterIndex = explicitChapterIndex ?? existing?.chapterIndex ?? 1;
    const labels = scanMarkdownLabels(content, resolved, chapterIndex);
    const wordCount = countMarkdownWords(content);
    this.chapters.set(resolved, { filePath: resolved, chapterIndex, wordCount, labels });
    this.rebuildNumbering();
  }

  updateBibFile(bibPath: string, content: string): void {
    const resolved = path.resolve(bibPath);
    this.bibEntriesByFile.set(resolved, scanBibFile(content, resolved));
  }

  rebuildNumbering(): void {
    const files = this.orderedFiles.length > 0 ? this.orderedFiles : Array.from(this.chapters.keys());
    const numbering = this.manifest?.academic?.numbering ?? 'chapter';
    let flatFig = 0;
    let flatTbl = 0;
    let flatEq = 0;

    for (const file of files) {
      const entry = this.chapters.get(file);
      if (!entry) {
        continue;
      }
      let chFig = 0;
      let chTbl = 0;
      let chEq = 0;
      for (const lbl of entry.labels) {
        if (lbl.kind === 'fig') {
          const num = numbering === 'none'
            ? ''
            : numbering === 'flat'
              ? String(++flatFig)
              : `${entry.chapterIndex || 1}.${++chFig}`;
          lbl.refText = num ? `Figure ${num}` : 'Figure';
        } else if (lbl.kind === 'tbl') {
          const num = numbering === 'none'
            ? ''
            : numbering === 'flat'
              ? String(++flatTbl)
              : `${entry.chapterIndex || 1}.${++chTbl}`;
          lbl.refText = num ? `Table ${num}` : 'Table';
        } else if (lbl.kind === 'eq') {
          const num = numbering === 'none'
            ? ''
            : numbering === 'flat'
              ? String(++flatEq)
              : `${entry.chapterIndex || 1}.${++chEq}`;
          lbl.refText = num ? `Equation (${num})` : 'Equation';
        }
      }
    }
  }

  getChapterEntry(filePath: string): ChapterIndexEntry | undefined {
    return this.chapters.get(path.resolve(filePath));
  }

  getTotalWordCount(): number {
    let total = 0;
    for (const entry of this.chapters.values()) {
      total += entry.wordCount;
    }
    return total;
  }

  getAllLabels(): IndexedLabelLocation[] {
    const all: IndexedLabelLocation[] = [];
    for (const entry of this.chapters.values()) {
      all.push(...entry.labels);
    }
    return all;
  }

  findLabel(id: string): IndexedLabelLocation | undefined {
    for (const entry of this.chapters.values()) {
      const found = entry.labels.find((l) => l.id === id);
      if (found) {
        return found;
      }
    }
    return undefined;
  }

  getDuplicateLabels(): Map<string, IndexedLabelLocation[]> {
    const byId = new Map<string, IndexedLabelLocation[]>();
    for (const lbl of this.getAllLabels()) {
      const list = byId.get(lbl.id) ?? [];
      list.push(lbl);
      byId.set(lbl.id, list);
    }
    const dups = new Map<string, IndexedLabelLocation[]>();
    for (const [id, list] of byId.entries()) {
      if (list.length > 1) {
        dups.set(id, list);
      }
    }
    return dups;
  }

  getAllBibEntries(): BibEntryLocation[] {
    const all: BibEntryLocation[] = [];
    for (const list of this.bibEntriesByFile.values()) {
      all.push(...list);
    }
    return all;
  }

  findBibEntry(key: string): BibEntryLocation | undefined {
    for (const list of this.bibEntriesByFile.values()) {
      const found = list.find((e) => e.key === key);
      if (found) {
        return found;
      }
    }
    return undefined;
  }
}
