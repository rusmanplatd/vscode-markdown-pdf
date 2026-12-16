# Design

## Context

See `proposal.md` for motivation and scope. In the current codebase:
- `src/extension.ts` calls `utils.parseFrontMatter(text)` only inside `convertMarkdownToHtml()`, so front-matter fields are unavailable to `makeHtml()` and `exportPdf()`.
- `src/utils.ts` (`buildPdfOptions`) does not forward Puppeteer's `outline` option (`puppeteer-core` `^24.40.0` already supports it).
- `src/markdown-it-include.ts` splices included Markdown files into `state.src` before parsing, discarding each included file's base directory and leaving any leading YAML front matter intact.
- `template/template.html` unconditionally injects `{{{mermaid}}}` and runs `mermaid.initialize(...)`, causing offline or diagram-free exports to hit `unpkg.com` or throw `ReferenceError`.

## Goals / Non-Goals

**Goals:**
- Establish a clean, pure-TypeScript configuration resolution layer (`VS Code settings` < `front-matter`, extensible to `book.yaml` in Phase 2) that is unit-testable without `vscode`.
- Keep all four Phase 1 capabilities backward-compatible with existing single-file exports and `sanitize: "gfm"`.
- Maintain strict separation between pure logic (`src/utils.ts`, `src/markdown-it-include.ts`) and VS Code host wiring (`src/extension.ts`).

**Non-Goals:**
- Multi-file `book.yaml` manifest discovery and "Export Book" commands (Phase 2).
- Academic citations, cross-references, footnotes, or TOC/LOF/LOT generation (Phase 3).
- Paged.js CSS Paged Media integration or built-in thesis/book CSS presets (Phase 4).
- Bundling Mermaid locally (Phase 1 only makes Mermaid conditional and offline-safe; local bundling can be evaluated separately due to VSIX size).

## Decisions

### 1. Lift front-matter parsing into `markdownPdf()` and pass a resolved config object
- **Choice**: Parse front matter once in `markdownPdf()` using `utils.parseFrontMatter(text)`, build a typed `ResolvedDocumentConfig` via a pure helper in `src/utils.ts` (`resolveDocumentConfig(settings, frontMatter)`), and pass it to `convertMarkdownToHtml()`, `makeHtml()`, `readStyles()`, and `exportPdf()`.
- **Rationale**: Eliminates duplicate parsing, makes all override rules unit-testable in `test/unit/`, and creates the exact seam where Phase 2's `book.yaml` layer will slot in (`settings < bookConfig < frontMatter`).
- **Alternative considered**: Re-parsing front matter inside `makeHtml()` and `exportPdf()`. Rejected because it duplicates YAML parsing and scatters type-validation logic across three functions.

### 2. Rebase relative image paths inside `markdown-it-include.ts` during include expansion
- **Choice**: Inside `replaceIncludes()`, after reading an included file, strip leading YAML front matter via `parseFrontMatter(content).content`, then rewrite relative Markdown image links (`![alt](url)`) and HTML `<img src="url">` tags (outside `findCodeRegions()` protected spans) from `path.dirname(filePath)` to paths relative to the top-level `rootDir` (normalized with POSIX `/` separators).
- **Rationale**: Reuses the existing `findCodeRegions()` guard so code blocks and inline code are never corrupted, works recursively for nested includes (`a.md -> ch1/index.md -> ch1/sub/sec.md`), and requires no changes to `markdown-it`'s token pipeline or `transformImageHref()`.
- **Alternative considered**: Tracking line-range source maps from `state.src` back to included file paths during `md.renderer.rules.image`. Rejected as significantly more complex and fragile across `markdown-it` core rules.

### 3. Conditional & guarded Mermaid rendering
- **Choice**: Detect Mermaid usage in the rendered HTML body (e.g., `/class="mermaid"/` or `class='mermaid'`) inside `buildHtmlViewData()` in `src/utils.ts`. When absent, omit both the `<script src="...">` tag and the inline `mermaid.initialize(...)` block from `template/template.html`. When present, wrap initialization in `if (typeof mermaid !== 'undefined') { ... }`.
- **Rationale**: Zero overhead for prose/math-only books and theses, eliminates unnecessary `networkidle0` waits on `unpkg.com`, and prevents uncaught page errors when offline.
- **Alternative considered**: Bundling `mermaid.min.js` directly in the VSIX immediately. Deferred because `mermaid.min.js` adds ~2.5 MB to the bundle and is not needed to eliminate the CDN hit for non-Mermaid documents.

### 4. HTML metadata escaping and Puppeteer `outline`
- **Choice**: Escape `title` and `author` with HTML entity escaping in `buildHtmlViewData()`, emit `<meta name="author" content="...">` only when `author` is non-empty, and pass `outline: config.outline` directly in `buildPdfOptions()`.
- **Rationale**: Prevents broken markup or XSS in `<title>`/`<meta>` when titles contain `<`, `>`, `&`, or `"`, and leverages Chromium's native PDF outline generator with zero extra dependencies.

## Risks / Trade-offs

- **Regex-based image rebasing in `markdown-it-include.ts`** -> Edge cases like Markdown image titles (`![alt](img.png "title")`) or angle-bracket destinations (`![alt](<my img.png>)`) must be handled carefully, and `http://`, `https://`, `data:`, `file://`, and absolute `/` paths must be skipped. Mitigation: cover all of these cases with dedicated unit tests in `test/unit/`.
- **Front-matter `styles` precedence** -> Replacing vs. appending to workspace `markdown-pdf.styles` could surprise users. Mitigation: treat front-matter `styles` as overriding `markdown-pdf.styles` when explicitly specified (matching how `format`, `margin`, and `headerTemplate` behave), and document this clearly.
- **Chromium `outline: true` behavior across versions** -> Older user-supplied `executablePath` Chromium binaries may ignore unknown print options harmlessly, while modern Chrome/Chromium generates the outline. Mitigation: default `markdown-pdf.outline` to `true` and allow users to disable it globally or per document.
