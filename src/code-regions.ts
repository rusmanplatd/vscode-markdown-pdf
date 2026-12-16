// Shared scanner for protected Markdown code regions (fenced code blocks and
// inline code spans) plus offset-to-line/character helpers.

export interface CodeRegion {
  start: number;
  end: number;
}

/**
 * Find all protected code regions (fenced code blocks and inline code) in the
 * source string. Returns sorted, non-overlapping regions.
 */
export function findCodeRegions(src: string): CodeRegion[] {
  const regions: CodeRegion[] = [];

  // Pass 1: find fenced code blocks (``` or ~~~ at line start)
  const fenceOpenRe = /^(`{3,}|~{3,})/gm;
  let openMatch: RegExpExecArray | null;
  while ((openMatch = fenceOpenRe.exec(src)) !== null) {
    const fenceChar = openMatch[1][0];
    const fenceLen = openMatch[1].length;
    const openEnd = openMatch.index + openMatch[0].length;

    const closingRe = new RegExp(
      `^${fenceChar === '`' ? '`' : '~'}{${fenceLen},}\\s*$`,
      'gm',
    );
    const nextLine = src.indexOf('\n', openEnd);
    if (nextLine === -1) {
      regions.push({ start: openMatch.index, end: src.length });
      break;
    }
    closingRe.lastIndex = nextLine + 1;
    const closeMatch = closingRe.exec(src);
    if (closeMatch) {
      const regionEnd = closeMatch.index + closeMatch[0].length;
      regions.push({ start: openMatch.index, end: regionEnd });
      fenceOpenRe.lastIndex = regionEnd;
    } else {
      regions.push({ start: openMatch.index, end: src.length });
      break;
    }
  }

  const fenceRegions = regions.slice();

  function fenceRegionAt(index: number): CodeRegion | undefined {
    let low = 0;
    let high = fenceRegions.length - 1;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const region = fenceRegions[mid];
      if (index < region.start) {
        high = mid - 1;
      } else if (index >= region.end) {
        low = mid + 1;
      } else {
        return region;
      }
    }
    return undefined;
  }

  function nextFenceStartFrom(from: number): number {
    let low = 0;
    let high = fenceRegions.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (fenceRegions[mid].start < from) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }
    return low < fenceRegions.length ? fenceRegions[low].start : src.length;
  }

  const blankLineRe = /\r?\n[ \t]*\r?\n/g;
  function nextParagraphBreak(from: number): number {
    blankLineRe.lastIndex = from;
    const m = blankLineRe.exec(src);
    return m ? m.index : src.length;
  }

  // Pass 2: find inline code spans outside fenced blocks
  let pos = 0;
  while (pos < src.length) {
    const ch = src[pos];
    if (ch !== '`') {
      const nextTick = src.indexOf('`', pos);
      if (nextTick === -1) {
        break;
      }
      pos = nextTick;
    }

    const fence = fenceRegionAt(pos);
    if (fence) {
      pos = fence.end;
      continue;
    }

    let openEnd = pos;
    while (openEnd < src.length && src[openEnd] === '`') {
      openEnd++;
    }
    const openLen = openEnd - pos;

    const searchLimit = Math.min(nextFenceStartFrom(openEnd), nextParagraphBreak(openEnd));
    let searchPos = openEnd;
    let closeStart = -1;
    while (searchPos < searchLimit) {
      const cand = src.indexOf('`', searchPos);
      if (cand === -1 || cand >= searchLimit) {
        break;
      }
      let candEnd = cand;
      while (candEnd < searchLimit && src[candEnd] === '`') {
        candEnd++;
      }
      if (candEnd - cand === openLen) {
        closeStart = cand;
        break;
      }
      searchPos = candEnd;
    }

    if (closeStart === -1) {
      pos = openEnd;
    } else {
      const end = closeStart + openLen;
      regions.push({ start: pos, end });
      pos = end;
    }
  }

  regions.sort((a, b) => a.start - b.start);
  return regions;
}

/** Binary-searches sorted CodeRegions to check whether `offset` falls inside code. */
export function isOffsetInCodeRegion(offset: number, regions: CodeRegion[]): boolean {
  let low = 0;
  let high = regions.length - 1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const r = regions[mid];
    if (offset < r.start) {
      high = mid - 1;
    } else if (offset >= r.end) {
      low = mid + 1;
    } else {
      return true;
    }
  }
  return false;
}

/** Converts a 0-based character offset in `src` to 0-based `{ line, character }`. */
export function offsetToPosition(src: string, offset: number): { line: number; character: number } {
  const clamped = Math.max(0, Math.min(offset, src.length));
  let line = 0;
  let lastNewline = -1;
  for (let i = 0; i < clamped; i++) {
    if (src.charCodeAt(i) === 10 /* \n */) {
      line++;
      lastNewline = i;
    }
  }
  return { line, character: clamped - lastNewline - 1 };
}
