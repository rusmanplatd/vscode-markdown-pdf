// Pure-TypeScript multi-file book assembler: turns a validated BookManifest
// into semantic <section> HTML blocks for full-book or single-chapter draft export.
import fs from 'fs';
import path from 'path';
import { BookManifest, RESERVED_SECTION_TOKENS } from './book-manifest';
import { AcademicIndex } from './academic-index';
import { replaceBookListPlaceholders } from './markdown-it-lists';
import { CitationManager, replaceBookBibliographyPlaceholder } from './citations';
import { parseFrontMatter } from './utils';

export interface AssembleChapterRenderContext {
  chapterIndex: number;
  academicIndex?: AcademicIndex;
  citedKeys?: Set<string>;
}

export interface AssembleBookOptions {
  manifest: BookManifest;
  renderMarkdown: (markdownBody: string, filePath: string, context?: AssembleChapterRenderContext) => string;
  /** Optional Pass-1 indexer invoked across all mainmatter chapters before rendering. */
  indexChapter?: (markdownBody: string, filePath: string, chapterIndex: number) => void;
  academicIndex?: AcademicIndex;
  citationManager?: CitationManager;
  citedKeys?: Set<string>;
  /** Optional absolute or bookRoot-relative path to assemble only that chapter as a draft. */
  chapterPath?: string;
}

export interface AssembledSection {
  role: 'frontmatter' | 'part' | 'chapter' | 'backmatter' | 'generated';
  sourcePath?: string;
  chapterIndex?: number;
  partTitle?: string;
  html: string;
}

export interface AssembledBook {
  html: string;
  sections: AssembledSection[];
  chapterFound: boolean;
  activeChapterFrontMatter: Record<string, unknown>;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Shifts HTML heading tags down by `offset` levels (clamped at <h6>) so
 * chapters nested under a Part <h1> form a clean PDF outline hierarchy.
 */
export function shiftHeadingLevels(html: string, offset: number): string {
  if (offset <= 0) {
    return html;
  }
  return html.replace(/<(\/?)h([1-6])(\b[^>]*)>/gi, (_match, slash: string, levelStr: string, attrs: string) => {
    const shifted = Math.min(6, Number(levelStr) + offset);
    return `<${slash}h${shifted}${attrs}>`;
  });
}

function renderFileSection(
  entryPath: string,
  role: 'frontmatter' | 'chapter' | 'backmatter',
  bookRoot: string,
  renderMarkdown: AssembleBookOptions['renderMarkdown'],
  options?: {
    chapterIndex?: number;
    partTitle?: string;
    headingShift?: number;
    academicIndex?: AcademicIndex;
    citedKeys?: Set<string>;
  },
): { section: AssembledSection; frontMatter: Record<string, unknown> } {
  const absPath = path.resolve(bookRoot, entryPath);
  const relPosix = path.relative(bookRoot, absPath).split(path.sep).join('/');
  const raw = fs.readFileSync(absPath, 'utf8');
  const parsed = parseFrontMatter(raw);
  let bodyHtml = renderMarkdown(parsed.content, absPath, {
    chapterIndex: options?.chapterIndex ?? 0,
    academicIndex: options?.academicIndex,
    citedKeys: options?.citedKeys,
  });
  if (options?.headingShift) {
    bodyHtml = shiftHeadingLevels(bodyHtml, options.headingShift);
  }

  const attrs = [`class="${role}"`, `data-source="${escapeHtml(relPosix)}"`];
  if (options?.chapterIndex !== undefined) {
    attrs.push(`data-chapter-index="${options.chapterIndex}"`);
  }
  if (options?.partTitle) {
    attrs.push(`data-part-title="${escapeHtml(options.partTitle)}"`);
  }

  return {
    section: {
      role,
      sourcePath: absPath,
      chapterIndex: options?.chapterIndex,
      partTitle: options?.partTitle,
      html: `<section ${attrs.join(' ')}>\n${bodyHtml}\n</section>`,
    },
    frontMatter: parsed.data,
  };
}

function renderGeneratedPlaceholder(token: string, groupRole: 'frontmatter' | 'backmatter'): AssembledSection {
  const marker = `[[${token.toUpperCase()}]]`;
  return {
    role: 'generated',
    html: `<section class="${groupRole} generated-${escapeHtml(token)}">${marker}</section>`,
  };
}

/**
 * Assembles all sections (or a single draft chapter) defined in a BookManifest.
 */
export function assembleBook(options: AssembleBookOptions): AssembledBook {
  const { manifest, renderMarkdown, indexChapter, academicIndex, citationManager, citedKeys } = options;
  const targetChapterPath = options.chapterPath
    ? path.resolve(manifest.bookRoot, options.chapterPath)
    : null;
  const isDraftMode = targetChapterPath !== null;
  const hasParts = manifest.sections.mainmatter.some((entry) => typeof entry !== 'string');

  // Optional Pass 1: index all sections in order (even in single-chapter draft mode)
  if (indexChapter) {
    for (const entry of manifest.sections.frontmatter) {
      if (!RESERVED_SECTION_TOKENS.has(entry)) {
        const absPath = path.resolve(manifest.bookRoot, entry);
        const parsed = parseFrontMatter(fs.readFileSync(absPath, 'utf8'));
        indexChapter(parsed.content, absPath, 0);
      }
    }
    let pass1Chapter = 0;
    for (const entry of manifest.sections.mainmatter) {
      const chapters = typeof entry === 'string' ? [entry] : entry.chapters;
      for (const ch of chapters) {
        pass1Chapter += 1;
        const absPath = path.resolve(manifest.bookRoot, ch);
        const parsed = parseFrontMatter(fs.readFileSync(absPath, 'utf8'));
        indexChapter(parsed.content, absPath, pass1Chapter);
      }
    }
    for (const entry of manifest.sections.backmatter) {
      if (!RESERVED_SECTION_TOKENS.has(entry)) {
        const absPath = path.resolve(manifest.bookRoot, entry);
        const parsed = parseFrontMatter(fs.readFileSync(absPath, 'utf8'));
        indexChapter(parsed.content, absPath, 0);
      }
    }
  }

  const sections: AssembledSection[] = [];
  let chapterFound = false;
  let activeChapterFrontMatter: Record<string, unknown> = {};

  if (!isDraftMode) {
    for (const entry of manifest.sections.frontmatter) {
      if (RESERVED_SECTION_TOKENS.has(entry)) {
        sections.push(renderGeneratedPlaceholder(entry, 'frontmatter'));
      } else {
        sections.push(renderFileSection(entry, 'frontmatter', manifest.bookRoot, renderMarkdown).section);
      }
    }
  }

  let chapterIndex = 0;
  const appendChapter = (chapterEntry: string, partTitle?: string): void => {
    chapterIndex += 1;
    const absPath = path.resolve(manifest.bookRoot, chapterEntry);
    if (targetChapterPath && absPath !== targetChapterPath) {
      return;
    }
    if (targetChapterPath && absPath === targetChapterPath) {
      chapterFound = true;
    }
    const rendered = renderFileSection(chapterEntry, 'chapter', manifest.bookRoot, renderMarkdown, {
      chapterIndex,
      partTitle,
      headingShift: hasParts ? 1 : 0,
      academicIndex,
      citedKeys,
    });
    if (targetChapterPath && absPath === targetChapterPath) {
      activeChapterFrontMatter = rendered.frontMatter;
    }
    sections.push(rendered.section);
  };

  for (const entry of manifest.sections.mainmatter) {
    if (typeof entry === 'string') {
      appendChapter(entry);
    } else {
      if (!isDraftMode) {
        sections.push({
          role: 'part',
          partTitle: entry.part,
          html: `<section class="part" data-part-title="${escapeHtml(entry.part)}">\n<h1 class="part-title">${escapeHtml(entry.part)}</h1>\n</section>`,
        });
      }
      for (const ch of entry.chapters) {
        appendChapter(ch, entry.part);
      }
    }
  }

  if (!isDraftMode) {
    for (const entry of manifest.sections.backmatter) {
      if (RESERVED_SECTION_TOKENS.has(entry)) {
        sections.push(renderGeneratedPlaceholder(entry, 'backmatter'));
      } else {
        sections.push(renderFileSection(entry, 'backmatter', manifest.bookRoot, renderMarkdown).section);
      }
    }
  }

  let html = sections.map((s) => s.html).join('\n<div class="page"></div>\n');
  if (!isDraftMode && academicIndex) {
    html = replaceBookListPlaceholders(html, academicIndex);
  }
  if (!isDraftMode && citationManager && citedKeys) {
    html = replaceBookBibliographyPlaceholder(html, citationManager, citedKeys);
  }

  return {
    html,
    sections,
    chapterFound: isDraftMode ? chapterFound : true,
    activeChapterFrontMatter,
  };
}
