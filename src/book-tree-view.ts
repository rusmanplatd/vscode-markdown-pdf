// Pure tree model builder for the Book Outline sidebar view.
import path from 'path';
import { RESERVED_SECTION_TOKENS } from './book-manifest';
import { BookWorkspaceIndex } from './book-workspace-index';

export interface BookTreeNode {
  id: string;
  label: string;
  description?: string;
  tooltip?: string;
  filePath?: string;
  chapterIndex?: number;
  contextValue: 'bookGroup' | 'bookPart' | 'bookChapter' | 'bookSection' | 'bookGenerated' | 'bookSummary';
  children?: BookTreeNode[];
}

function formatWords(count: number): string {
  return `${count.toLocaleString('en-US')}w`;
}

/** Builds the hierarchical Book Outline tree model from a loaded BookWorkspaceIndex. */
export function buildBookTreeNodes(index: BookWorkspaceIndex): BookTreeNode[] {
  const manifest = index.manifest;
  if (!manifest) {
    return [];
  }

  const nodes: BookTreeNode[] = [];

  if (manifest.sections.frontmatter.length > 0) {
    const children: BookTreeNode[] = manifest.sections.frontmatter.map((entry, idx) => {
      if (RESERVED_SECTION_TOKENS.has(entry)) {
        return {
          id: `fm-gen-${idx}-${entry}`,
          label: entry.toUpperCase(),
          description: 'generated',
          contextValue: 'bookGenerated',
        };
      }
      const absPath = path.resolve(manifest.bookRoot, entry);
      const wc = index.getChapterEntry(absPath)?.wordCount ?? 0;
      return {
        id: `fm-${absPath}`,
        label: path.basename(entry),
        description: formatWords(wc),
        tooltip: entry,
        filePath: absPath,
        contextValue: 'bookSection',
      };
    });
    nodes.push({
      id: 'group-frontmatter',
      label: 'Front Matter',
      contextValue: 'bookGroup',
      children,
    });
  }

  if (manifest.sections.mainmatter.length > 0) {
    let chIdx = 0;
    const mainChildren: BookTreeNode[] = [];
    for (let i = 0; i < manifest.sections.mainmatter.length; i++) {
      const entry = manifest.sections.mainmatter[i];
      if (typeof entry === 'string') {
        chIdx += 1;
        const absPath = path.resolve(manifest.bookRoot, entry);
        const wc = index.getChapterEntry(absPath)?.wordCount ?? 0;
        mainChildren.push({
          id: `ch-${absPath}`,
          label: `${chIdx}. ${path.basename(entry)}`,
          description: formatWords(wc),
          tooltip: entry,
          filePath: absPath,
          chapterIndex: chIdx,
          contextValue: 'bookChapter',
        });
      } else {
        const partChildren: BookTreeNode[] = entry.chapters.map((ch) => {
          chIdx += 1;
          const absPath = path.resolve(manifest.bookRoot, ch);
          const wc = index.getChapterEntry(absPath)?.wordCount ?? 0;
          return {
            id: `ch-${absPath}`,
            label: `${chIdx}. ${path.basename(ch)}`,
            description: formatWords(wc),
            tooltip: ch,
            filePath: absPath,
            chapterIndex: chIdx,
            contextValue: 'bookChapter',
          };
        });
        mainChildren.push({
          id: `part-${i}-${entry.part}`,
          label: entry.part,
          contextValue: 'bookPart',
          children: partChildren,
        });
      }
    }
    nodes.push({
      id: 'group-mainmatter',
      label: 'Main Matter',
      contextValue: 'bookGroup',
      children: mainChildren,
    });
  }

  if (manifest.sections.backmatter.length > 0) {
    const children: BookTreeNode[] = manifest.sections.backmatter.map((entry, idx) => {
      if (RESERVED_SECTION_TOKENS.has(entry)) {
        return {
          id: `bm-gen-${idx}-${entry}`,
          label: entry.toUpperCase(),
          description: 'generated',
          contextValue: 'bookGenerated',
        };
      }
      const absPath = path.resolve(manifest.bookRoot, entry);
      const wc = index.getChapterEntry(absPath)?.wordCount ?? 0;
      return {
        id: `bm-${absPath}`,
        label: path.basename(entry),
        description: formatWords(wc),
        tooltip: entry,
        filePath: absPath,
        contextValue: 'bookSection',
      };
    });
    nodes.push({
      id: 'group-backmatter',
      label: 'Back Matter',
      contextValue: 'bookGroup',
      children,
    });
  }

  nodes.push({
    id: 'book-summary',
    label: manifest.title || path.basename(manifest.bookRoot),
    description: `Total: ${formatWords(index.getTotalWordCount())}`,
    contextValue: 'bookSummary',
  });

  return nodes;
}
