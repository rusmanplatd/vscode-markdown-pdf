// Pure diagnostic scanner for open Markdown files: flags unresolved cross-refs,
// missing citation keys, duplicate labels, and missing relative image/include files.
import fs from 'fs';
import path from 'path';
import { BookWorkspaceIndex } from './book-workspace-index';
import { findCodeRegions, isOffsetInCodeRegion, offsetToPosition } from './code-regions';

export type BookDiagnosticCode =
  | 'unresolved-crossref'
  | 'missing-citation'
  | 'duplicate-label'
  | 'missing-asset';

export interface BookDiagnostic {
  code: BookDiagnosticCode;
  message: string;
  startLine: number;
  startChar: number;
  endLine: number;
  endChar: number;
}

const CROSSREF_RE = /@((?:fig|tbl|eq|sec):[A-Za-z0-9_-]+(?:[.:][A-Za-z0-9_-]+)*)/g;
const BRACKET_CITE_RE = /\[([^\]]*?-?@[A-Za-z0-9_:-]+[^\]]*)\]/g;
const CITE_KEY_RE = /-?@([A-Za-z0-9_:-]+)/g;
const CROSSREF_PREFIX_RE = /^(?:fig|tbl|eq|sec):/;
const IMAGE_RE = /!\[[^\]]*\]\(\s*(?:<([^>\r\n]+)>|([^\s)]+))[^)]*\)/g;
const INCLUDE_RE = /:\[[^\]]+\]\(\s*([^\s)]+)\s*\)/g;

function isLocalRelativePath(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('/')) {
    return false;
  }
  return !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
}

/** Scans a Markdown document outside code regions and returns authoring diagnostics. */
export function scanDocumentDiagnostics(
  docText: string,
  docPath: string,
  index: BookWorkspaceIndex,
): BookDiagnostic[] {
  const diagnostics: BookDiagnostic[] = [];
  const regions = findCodeRegions(docText);
  const docDir = path.dirname(path.resolve(docPath));
  const resolvedDocPath = path.resolve(docPath);

  const pushDiag = (code: BookDiagnosticCode, message: string, startOffset: number, length: number): void => {
    const start = offsetToPosition(docText, startOffset);
    const end = offsetToPosition(docText, startOffset + length);
    diagnostics.push({
      code,
      message,
      startLine: start.line,
      startChar: start.character,
      endLine: end.line,
      endChar: end.character,
    });
  };

  // 1. Unresolved cross-references
  let m: RegExpExecArray | null;
  CROSSREF_RE.lastIndex = 0;
  while ((m = CROSSREF_RE.exec(docText)) !== null) {
    if (isOffsetInCodeRegion(m.index, regions)) {
      continue;
    }
    const id = m[1];
    if (!index.findLabel(id)) {
      pushDiag('unresolved-crossref', `Unresolved cross-reference '@${id}'.`, m.index, m[0].length);
    }
  }

  // 2. Unknown citation keys inside [...] (only when bibliography is loaded/configured)
  const hasBibliography = index.getAllBibEntries().length > 0 || Boolean(index.manifest?.academic?.bibliography?.length);
  if (hasBibliography) {
    BRACKET_CITE_RE.lastIndex = 0;
    while ((m = BRACKET_CITE_RE.exec(docText)) !== null) {
      if (isOffsetInCodeRegion(m.index, regions)) {
        continue;
      }
      const inner = m[1];
      CITE_KEY_RE.lastIndex = 0;
      let km: RegExpExecArray | null;
      while ((km = CITE_KEY_RE.exec(inner)) !== null) {
        const key = km[1];
        if (CROSSREF_PREFIX_RE.test(key)) {
          continue;
        }
        if (!index.findBibEntry(key)) {
          pushDiag(
            'missing-citation',
            `Unknown citation key '@${key}'.`,
            m.index + 1 + km.index,
            km[0].length,
          );
        }
      }
    }
  }

  // 3. Duplicate labels defined in this file
  const duplicates = index.getDuplicateLabels();
  for (const [id, locations] of duplicates.entries()) {
    for (const loc of locations) {
      if (path.resolve(loc.filePath) === resolvedDocPath) {
        diagnostics.push({
          code: 'duplicate-label',
          message: `Duplicate label '#${id}' (defined ${locations.length} times across the book).`,
          startLine: loc.line,
          startChar: loc.character,
          endLine: loc.line,
          endChar: loc.character + loc.length,
        });
      }
    }
  }

  // 4. Missing local relative images
  IMAGE_RE.lastIndex = 0;
  while ((m = IMAGE_RE.exec(docText)) !== null) {
    if (isOffsetInCodeRegion(m.index, regions)) {
      continue;
    }
    const target = (m[1] ?? m[2] ?? '').trim();
    if (!isLocalRelativePath(target)) {
      continue;
    }
    const absTarget = path.resolve(docDir, target);
    if (!fs.existsSync(absTarget)) {
      pushDiag('missing-asset', `Missing image file '${target}'.`, m.index, m[0].length);
    }
  }

  // 5. Missing local relative includes :[alt](file.md)
  INCLUDE_RE.lastIndex = 0;
  while ((m = INCLUDE_RE.exec(docText)) !== null) {
    if (isOffsetInCodeRegion(m.index, regions)) {
      continue;
    }
    const target = m[1].trim();
    if (!isLocalRelativePath(target)) {
      continue;
    }
    const absTarget = path.resolve(docDir, target);
    if (!fs.existsSync(absTarget)) {
      pushDiag('missing-asset', `Missing include file '${target}'.`, m.index, m[0].length);
    }
  }

  return diagnostics;
}
