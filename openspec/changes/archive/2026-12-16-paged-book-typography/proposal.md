# Proposal

## Why

Chromium's native `page.pdf()` header and footer templates apply a single static layout to every page, making it impossible to meet standard book and university thesis formatting requirements: unnumbered title pages, lowercase Roman numerals (`i, ii, iii`) in front matter resetting to Arabic numerals (`1, 2, 3`) at Chapter 1, dynamic running chapter headers, asymmetric duplex (`:left` / `:right`) binding margins, real page numbers in Table of Contents / List of Figures / List of Tables, and bottom-of-page footnotes. Adding an opt-in **Paged.js** CSS Paged Media engine inside Puppeteer—paired with built-in Thesis, Technical Book, and Trade/Novel CSS presets—delivers publication-grade book and thesis typography with zero external binary dependencies while keeping fast `standard` mode as the default.

## What Changes

- Bundle `pagedjs` locally in the extension and add an opt-in `layout.engine` setting (`"standard"` default | `"paged"`, configurable in VS Code settings, `book.yaml`, or front matter).
- Orchestrate Puppeteer rendering in `paged` mode so fonts and Mermaid diagrams finish rendering *before* `window.PagedPolyfill.preview()` paginates the DOM, then call `page.pdf()` with `preferCSSPageSize: true`, `displayHeaderFooter: false`, and `outline: true`.
- Author a shared print-CSS foundation (`styles/presets/paged-base.css`) implementing named `@page` rules (`cover`, `frontmatter`, `main`, `chapter:first`), Roman-to-Arabic page counter reset, running headers (`string-set`), duplex `:left`/`:right` margins, `target-counter()` leader page numbers for `<nav class="toc|lof|lot">`, `@footnote` bottom-of-page placement, and print break hygiene (widows/orphans, `break-after: avoid` on headings, repeating `thead` on multi-page tables).
- Ship three opinionated, user-overridable typography presets (`thesis`, `book`, `novel`) plus `none`, selectable via `layout.preset` in `book.yaml`, front matter, or settings.
- Automatically switch Phase 3 footnotes to `footnoteMode: 'paged'` when `layout.engine === 'paged'`.

## Capabilities

### New Capabilities

- `paged-layout-engine`: Opt-in Paged.js CSS Paged Media execution inside Puppeteer with deterministic Mermaid/font synchronization and `preferCSSPageSize` PDF export.
- `book-pagination-rules`: Shared CSS Paged Media rules for named page groups, Roman-to-Arabic numbering, running headers, duplex binding margins, TOC/LOF/LOT `target-counter()` page numbers, and page-bottom footnotes.
- `book-typography-presets`: Built-in `thesis`, `book`, and `novel` CSS presets (plus `none`) that layer cleanly under user stylesheets.

### Modified Capabilities

<!-- Default layout.engine remains "standard", preserving existing single-file export speed and behavior. -->

## Impact

- **Dependencies**: Add `pagedjs` (local polyfill asset packaged in the VSIX for 100% offline operation).
- **Stylesheets**: New `styles/presets/paged-base.css`, `styles/presets/thesis.css`, `styles/presets/book.css`, `styles/presets/novel.css`.
- **Core modules**: `src/utils.ts` (`buildPdfOptions` with `preferCSSPageSize`, `buildHtmlViewData` for paged runtime injection), `src/extension.ts` (Puppeteer paged orchestration & timeout/error reporting), `template/template.html`, `package.json` (`markdown-pdf.layout.engine`, `markdown-pdf.layout.preset`, `markdown-pdf.layout.duplex`).
- **Tests**: Unit tests for PDF option/template generation and preset resolution, plus integration tests verifying Paged.js pagination in headless Chromium.
