// Pure-TypeScript book.yaml / markdown-pdf.book.yaml discovery, parsing,
// and validation. Kept free of 'vscode' imports for fast unit testing.
import fs from 'fs';
import path from 'path';
import * as yaml from 'js-yaml';
import type { DocumentExportSettings, MarginConfig } from './utils';
import type { AcademicNumberingMode } from './academic-index';

export interface BookAcademicConfig {
  footnotes?: boolean;
  numbering?: AcademicNumberingMode;
  sectionNumbers?: boolean;
  tocDepth?: number;
  bibliography?: string[];
  csl?: string;
}

export const MANIFEST_FILENAMES = ['markdown-pdf.book.yaml', 'book.yaml'] as const;
export const RESERVED_SECTION_TOKENS = new Set(['toc', 'lof', 'lot', 'bibliography']);

export interface BookPartGroup {
  part: string;
  chapters: string[];
}

export type MainmatterEntry = string | BookPartGroup;

export interface BookManifest {
  manifestPath: string;
  bookRoot: string;
  title?: string;
  subtitle?: string;
  author?: string;
  date?: string;
  lang?: string;
  output?: string;
  exportDefaults: Partial<DocumentExportSettings>;
  academic?: BookAcademicConfig;
  sections: {
    frontmatter: string[];
    mainmatter: MainmatterEntry[];
    backmatter: string[];
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isInsideOrEqual(candidateDir: string, boundaryDir: string): boolean {
  const rel = path.relative(boundaryDir, candidateDir);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Walks upward from startPath (file or directory) looking for
 * markdown-pdf.book.yaml or book.yaml, stopping at workspaceRoot if provided.
 */
export function discoverBookManifest(startPath: string, workspaceRoot?: string): string | null {
  if (!startPath) {
    return null;
  }

  let currentDir = path.resolve(startPath);
  try {
    if (fs.existsSync(currentDir) && fs.statSync(currentDir).isFile()) {
      currentDir = path.dirname(currentDir);
    }
  } catch {
    currentDir = path.dirname(currentDir);
  }

  const resolvedBoundary = workspaceRoot ? path.resolve(workspaceRoot) : null;
  if (resolvedBoundary && !isInsideOrEqual(currentDir, resolvedBoundary)) {
    return null;
  }

  while (true) {
    for (const filename of MANIFEST_FILENAMES) {
      const candidate = path.join(currentDir, filename);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }

    if (resolvedBoundary && currentDir === resolvedBoundary) {
      break;
    }

    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) {
      break;
    }
    currentDir = parentDir;
  }

  return null;
}

export interface BookExportTargetOptions {
  mode: 'book' | 'chapter';
  overridePath?: string;
  activeFilePath?: string;
  activeLanguageId?: string;
  workspaceRoot?: string;
  fallbackManifestPath?: string;
}

export type BookExportTargetResult =
  | { ok: true; manifestPath: string; targetFilePath: string }
  | { ok: false; reason: 'no-editor' | 'not-markdown' | 'no-manifest' };

/**
 * Resolves the target book manifest and source file for Export Book or Export Current Chapter.
 * Allows book exports from book.yaml, any file inside a book folder, or a workspace fallback.
 */
export function resolveBookExportTarget(options: BookExportTargetOptions): BookExportTargetResult {
  const { mode, overridePath, activeFilePath, activeLanguageId, workspaceRoot, fallbackManifestPath } = options;

  if (mode === 'chapter') {
    const targetFilePath = overridePath || activeFilePath;
    if (!targetFilePath) {
      return { ok: false, reason: 'no-editor' };
    }
    if (!overridePath && activeLanguageId !== 'markdown') {
      return { ok: false, reason: 'not-markdown' };
    }
    const manifestPath = discoverBookManifest(targetFilePath, workspaceRoot);
    if (!manifestPath) {
      return { ok: false, reason: 'no-manifest' };
    }
    return { ok: true, manifestPath, targetFilePath };
  }

  const candidatePath = overridePath || activeFilePath;
  const discovered = candidatePath ? discoverBookManifest(candidatePath, workspaceRoot) : null;
  const manifestPath = discovered || fallbackManifestPath || null;
  if (!manifestPath) {
    return { ok: false, reason: 'no-manifest' };
  }
  return { ok: true, manifestPath, targetFilePath: manifestPath };
}

function resolveBookAssetPath(rawPath: string, bookRoot: string): string {
  if (/^https?:\/\//i.test(rawPath) || path.isAbsolute(rawPath)) {
    return rawPath;
  }
  return path.resolve(bookRoot, rawPath);
}

function validateSectionFile(entryPath: string, bookRoot: string, manifestPath: string): void {
  if (RESERVED_SECTION_TOKENS.has(entryPath)) {
    return;
  }
  const absPath = path.resolve(bookRoot, entryPath);
  if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
    throw new Error(`Book manifest '${manifestPath}' references missing file '${entryPath}' (resolved to '${absPath}').`);
  }
}

function parseStringList(value: unknown, fieldName: string, manifestPath: string): string[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string' && item.trim().length > 0)) {
    throw new Error(`Book manifest '${manifestPath}': '${fieldName}' must be an array of non-empty strings.`);
  }
  return value.map((item) => item.trim());
}

function parseMainmatter(value: unknown, manifestPath: string): MainmatterEntry[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`Book manifest '${manifestPath}': 'sections.mainmatter' must be an array.`);
  }

  const entries: MainmatterEntry[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item.trim().length > 0) {
      entries.push(item.trim());
    } else if (isPlainRecord(item) && typeof item.part === 'string' && item.part.trim().length > 0) {
      const chapters = parseStringList(item.chapters, 'sections.mainmatter[].chapters', manifestPath);
      if (chapters.length === 0) {
        throw new Error(`Book manifest '${manifestPath}': part '${item.part}' must contain at least one chapter.`);
      }
      entries.push({ part: item.part.trim(), chapters });
    } else {
      throw new Error(
        `Book manifest '${manifestPath}': each entry in 'sections.mainmatter' must be a file path or { part, chapters }.`,
      );
    }
  }
  return entries;
}

function extractExportDefaults(data: Record<string, unknown>, bookRoot: string): Partial<DocumentExportSettings> {
  const layout = isPlainRecord(data.layout) ? data.layout : (isPlainRecord(data.pdf) ? data.pdf : {});
  const source: Record<string, unknown> = { ...data, ...layout };
  const defaults: Partial<DocumentExportSettings> = {};

  if (typeof data.title === 'string' && data.title.trim()) {
    defaults.title = data.title.trim();
  }
  if (typeof data.author === 'string' && data.author.trim()) {
    defaults.author = data.author.trim();
  }
  if (typeof source.format === 'string' && source.format.trim()) {
    defaults.format = source.format.trim();
  }
  if (typeof source.width === 'string') {
    defaults.width = source.width;
  }
  if (typeof source.height === 'string') {
    defaults.height = source.height;
  }
  if (source.orientation === 'portrait' || source.orientation === 'landscape') {
    defaults.orientation = source.orientation;
  }
  const marginSource = isPlainRecord(source.margin) ? source.margin : (isPlainRecord(source.margins) ? source.margins : undefined);
  if (marginSource) {
    const m: Partial<MarginConfig> = {};
    if (typeof marginSource.top === 'string') { m.top = marginSource.top; }
    if (typeof marginSource.right === 'string') { m.right = marginSource.right; }
    if (typeof marginSource.bottom === 'string') { m.bottom = marginSource.bottom; }
    if (typeof marginSource.left === 'string') { m.left = marginSource.left; }
    if (typeof marginSource.inner === 'string') { m.inner = marginSource.inner; }
    if (typeof marginSource.outer === 'string') { m.outer = marginSource.outer; }
    if (Object.keys(m).length > 0) {
      defaults.margin = m as MarginConfig;
    }
  }
  if (source.engine === 'standard' || source.engine === 'paged') {
    defaults.layoutEngine = source.engine;
  }
  if (source.preset === 'none' || source.preset === 'thesis' || source.preset === 'book' || source.preset === 'novel') {
    defaults.layoutPreset = source.preset;
  }
  if (typeof source.duplex === 'boolean') {
    defaults.duplex = source.duplex;
  }
  if (typeof source.displayHeaderFooter === 'boolean') {
    defaults.displayHeaderFooter = source.displayHeaderFooter;
  }
  if (typeof source.headerTemplate === 'string') {
    defaults.headerTemplate = source.headerTemplate;
  }
  if (typeof source.footerTemplate === 'string') {
    defaults.footerTemplate = source.footerTemplate;
  }
  if (typeof source.outline === 'boolean') {
    defaults.outline = source.outline;
  }
  if (typeof source.styles === 'string' && source.styles.trim()) {
    defaults.styles = [resolveBookAssetPath(source.styles.trim(), bookRoot)];
  } else if (Array.isArray(source.styles) && source.styles.every((s) => typeof s === 'string')) {
    defaults.styles = source.styles.map((s) => resolveBookAssetPath(s.trim(), bookRoot));
  }

  return defaults;
}

/**
 * Loads, parses, and validates a book manifest YAML file, verifying that all
 * referenced section files exist on disk.
 */
export function loadBookManifest(manifestPath: string): BookManifest {
  const resolvedManifestPath = path.resolve(manifestPath);
  const bookRoot = path.dirname(resolvedManifestPath);
  const rawYaml = fs.readFileSync(resolvedManifestPath, 'utf8');
  const parsed = yaml.load(rawYaml);

  if (!isPlainRecord(parsed)) {
    throw new Error(`Book manifest '${resolvedManifestPath}' must be a YAML mapping object.`);
  }
  if (!isPlainRecord(parsed.sections)) {
    throw new Error(`Book manifest '${resolvedManifestPath}' must define a 'sections' mapping.`);
  }

  const frontmatter = parseStringList(parsed.sections.frontmatter, 'sections.frontmatter', resolvedManifestPath);
  const mainmatter = parseMainmatter(parsed.sections.mainmatter, resolvedManifestPath);
  const backmatter = parseStringList(parsed.sections.backmatter, 'sections.backmatter', resolvedManifestPath);

  if (frontmatter.length === 0 && mainmatter.length === 0 && backmatter.length === 0) {
    throw new Error(`Book manifest '${resolvedManifestPath}' must list at least one section file.`);
  }

  for (const entry of frontmatter) {
    validateSectionFile(entry, bookRoot, resolvedManifestPath);
  }
  for (const entry of mainmatter) {
    if (typeof entry === 'string') {
      validateSectionFile(entry, bookRoot, resolvedManifestPath);
    } else {
      for (const ch of entry.chapters) {
        validateSectionFile(ch, bookRoot, resolvedManifestPath);
      }
    }
  }
  for (const entry of backmatter) {
    validateSectionFile(entry, bookRoot, resolvedManifestPath);
  }

  const output = typeof parsed.output === 'string' && parsed.output.trim()
    ? path.resolve(bookRoot, parsed.output.trim())
    : undefined;

  let academic: BookAcademicConfig | undefined;
  if (isPlainRecord(parsed.academic)) {
    academic = {};
    if (typeof parsed.academic.footnotes === 'boolean') {
      academic.footnotes = parsed.academic.footnotes;
    }
    if (parsed.academic.numbering === 'chapter' || parsed.academic.numbering === 'flat' || parsed.academic.numbering === 'none') {
      academic.numbering = parsed.academic.numbering;
    }
    if (typeof parsed.academic.sectionNumbers === 'boolean') {
      academic.sectionNumbers = parsed.academic.sectionNumbers;
    }
    if (typeof parsed.academic.tocDepth === 'number' && parsed.academic.tocDepth >= 1) {
      academic.tocDepth = Math.floor(parsed.academic.tocDepth);
    }
    if (typeof parsed.academic.bibliography === 'string' && parsed.academic.bibliography.trim()) {
      academic.bibliography = [resolveBookAssetPath(parsed.academic.bibliography.trim(), bookRoot)];
    } else if (Array.isArray(parsed.academic.bibliography) && parsed.academic.bibliography.every((b) => typeof b === 'string')) {
      academic.bibliography = parsed.academic.bibliography.map((b) => resolveBookAssetPath(b.trim(), bookRoot));
    }
    if (typeof parsed.academic.csl === 'string' && parsed.academic.csl.trim()) {
      const cslVal = parsed.academic.csl.trim();
      academic.csl = cslVal.toLowerCase().endsWith('.csl') ? resolveBookAssetPath(cslVal, bookRoot) : cslVal;
    }
  }

  return {
    manifestPath: resolvedManifestPath,
    bookRoot,
    title: typeof parsed.title === 'string' ? parsed.title.trim() : undefined,
    subtitle: typeof parsed.subtitle === 'string' ? parsed.subtitle.trim() : undefined,
    author: typeof parsed.author === 'string' ? parsed.author.trim() : undefined,
    date: typeof parsed.date === 'string' ? parsed.date.trim() : undefined,
    lang: typeof parsed.lang === 'string' ? parsed.lang.trim() : undefined,
    output,
    exportDefaults: extractExportDefaults(parsed, bookRoot),
    academic,
    sections: {
      frontmatter,
      mainmatter,
      backmatter,
    },
  };
}
