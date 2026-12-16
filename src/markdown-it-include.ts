// markdown-it plugin: expands :[alt](path/to/file.md) include directives
// before rendering, while preserving content inside fenced and inline code
// regions.
import type { MarkdownIt } from 'markdown-it';
import fs from 'fs';
import path from 'path';
import { parseFrontMatter } from './utils';
import { findCodeRegions } from './code-regions';

interface MarkdownItIncludeOptions {
  root: string;
  throwError?: boolean;
}

const INCLUDE_RE = /:\[.+?\]\(\s*(.+?\..+?)\s*\)/;

function isRelativeAssetPath(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return false;
  }
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) {
    return false;
  }
  // Skip URI schemes (http:, https:, data:, file:, mailto:, etc.) and Windows drive letters.
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return false;
  }
  return true;
}

function rebaseAssetPath(rawUrl: string, fromDir: string, toDir: string): string {
  const abs = path.resolve(fromDir, rawUrl);
  const rel = path.relative(toDir, abs).split(path.sep).join('/');
  return rel || rawUrl;
}

function rebaseRelativeImages(text: string, fromDir: string, toDir: string): string {
  if (path.resolve(fromDir) === path.resolve(toDir)) {
    return text;
  }

  // Rewrite Markdown image links: ![alt](dest) or ![alt](<dest with spaces> "title")
  let out = text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (full, alt: string, inner: string) => {
    const destMatch = inner.match(/^(\s*)(?:<([^>\r\n]+)>|([^\s)]+))([\s\S]*)$/);
    if (!destMatch) {
      return full;
    }
    const leading = destMatch[1];
    const bracketed = destMatch[2] !== undefined;
    const rawDest = bracketed ? destMatch[2] : destMatch[3];
    const trailing = destMatch[4] || '';
    if (!isRelativeAssetPath(rawDest)) {
      return full;
    }
    const rebased = rebaseAssetPath(rawDest, fromDir, toDir);
    const formattedDest = bracketed ? `<${rebased}>` : rebased;
    return `![${alt}](${leading}${formattedDest}${trailing})`;
  });

  // Rewrite raw HTML <img ... src="..."> tags
  out = out.replace(/<img\b([^>]*?)\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')([^>]*)>/gi, (full, before: string, dbl: string | undefined, sgl: string | undefined, after: string) => {
    const quote = dbl !== undefined ? '"' : "'";
    const rawSrc = dbl !== undefined ? dbl : (sgl ?? '');
    if (!isRelativeAssetPath(rawSrc)) {
      return full;
    }
    const rebased = rebaseAssetPath(rawSrc, fromDir, toDir);
    return `<img${before}src=${quote}${rebased}${quote}${after}>`;
  });

  return out;
}

function replaceIncludes(
  src: string,
  rootDir: string,
  baseRootDir: string,
  throwError: boolean,
  parentFilePath: string | null,
  filesProcessed: string[],
): string {
  const regions = findCodeRegions(src);
  const shouldRebase = parentFilePath !== null;

  // Process include directives only in text outside code regions
  let result = '';
  let pos = 0;

  for (const region of regions) {
    // Process the gap before this code region
    if (region.start > pos) {
      const gap = shouldRebase ? rebaseRelativeImages(src.slice(pos, region.start), rootDir, baseRootDir) : src.slice(pos, region.start);
      result += processIncludes(gap, rootDir, baseRootDir, throwError, parentFilePath, filesProcessed);
    }
    // Copy code region verbatim
    result += src.slice(region.start, region.end);
    pos = region.end;
  }

  // Process remaining text after the last code region
  if (pos < src.length) {
    const tail = shouldRebase ? rebaseRelativeImages(src.slice(pos), rootDir, baseRootDir) : src.slice(pos);
    result += processIncludes(tail, rootDir, baseRootDir, throwError, parentFilePath, filesProcessed);
  }

  return result;
}

function processIncludes(
  text: string,
  rootDir: string,
  baseRootDir: string,
  throwError: boolean,
  parentFilePath: string | null,
  filesProcessed: string[],
): string {
  let cap: RegExpExecArray | null;

  while ((cap = INCLUDE_RE.exec(text))) {
    const includePath = cap[1].trim();
    const filePath = path.resolve(rootDir, includePath);
    let replacement: string;
    let errorMessage: string | undefined;

    if (!fs.existsSync(filePath)) {
      errorMessage = `File '${filePath}' not found.`;
    } else if (filesProcessed.includes(filePath)) {
      errorMessage = `Circular reference between '${filePath}' and '${parentFilePath}'.`;
    }

    if (errorMessage) {
      if (throwError) {
        throw new Error(errorMessage);
      }
      replacement = `\n\n# INCLUDE ERROR: ${errorMessage}\n\n`;
    } else {
      const rawContent = fs.readFileSync(filePath, 'utf8');
      let content = parseFrontMatter(rawContent).content;
      // Recursively process includes in the included file
      const newProcessed = [...filesProcessed];
      if (parentFilePath) {
        newProcessed.push(parentFilePath);
      }
      newProcessed.push(filePath);
      content = replaceIncludes(content, path.dirname(filePath), baseRootDir, throwError, filePath, newProcessed);

      // Remove one trailing newline to avoid unintended paragraph breaks
      if (content.endsWith('\n')) {
        content = content.slice(0, -1);
      }
      replacement = content;
    }

    text = text.slice(0, cap.index) + replacement + text.slice(cap.index + cap[0].length);
  }

  return text;
}

/** Installs the include plugin that expands :[alt](path) directives at parse time. */
export function markdownItInclude(md: MarkdownIt, options: string | MarkdownItIncludeOptions): void {
  const opts: MarkdownItIncludeOptions =
    typeof options === 'string' ? { root: options } : options;
  const root = opts.root || '.';
  const throwError = opts.throwError ?? true;

  md.core.ruler.before('normalize', 'include', (state) => {
    state.src = replaceIncludes(state.src, root, root, throwError, null, []);
  });
}
