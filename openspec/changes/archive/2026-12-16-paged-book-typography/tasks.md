# Tasks

## 1. Paged.js Polyfill Packaging & Configuration

- [x] 1.1 Add `pagedjs` dependency to `package.json`, ensure its browser polyfill (`paged.polyfill.js`) is packaged in the VSIX (updating build script / `.vscodeignore` if needed), and add `markdown-pdf.layout.engine` (`"standard"` | `"paged"`), `markdown-pdf.layout.preset` (`"none"` | `"thesis"` | `"book"` | `"novel"`), and `markdown-pdf.layout.duplex` (boolean) settings; verify `npm run build` and asset presence test pass.
- [x] 1.2 Extend `buildPdfOptions()` and `buildHtmlViewData()` in `src/utils.ts` to support `preferCSSPageSize: true` / `displayHeaderFooter: false` in `paged` mode, inject `window.PagedConfig = { auto: false }` + local `paged.polyfill.js` script URL, and generate inline `@page` size/margin/duplex CSS rules from resolved config; verify with unit tests.

## 2. Shared Pagination CSS & Typography Presets

- [x] 2.1 Create `styles/presets/paged-base.css` implementing named `@page` rules (`cover`, `frontmatter`, `main`, `chapter:first`), Roman-to-Arabic page counter reset, `string-set` running headers, `:left`/`:right` duplex rules, `target-counter()` TOC/LOF/LOT leaders, `@footnote` bottom-of-page styling, and print break hygiene (`orphans`/`widows`, `break-after: avoid`, repeating `thead`); verify preset loading order in unit tests.
- [x] 2.2 Create `styles/presets/thesis.css`, `styles/presets/book.css`, and `styles/presets/novel.css`, and update `readStyles()` in `src/extension.ts` so preset CSS loads after base styles and strictly before user `styles` overrides; verify cascade order with unit tests.

## 3. Puppeteer Paged Orchestration & Footnote Coupling

- [x] 3.1 Update `exportPdf()` in `src/extension.ts` so `paged` mode awaits `document.fonts.ready`, Mermaid rendering (when present), and `window.PagedPolyfill.preview()` before invoking `page.pdf()`, and automatically defaults Phase 3 footnotes to `footnoteMode: 'paged'`; verify `npm run check` and `npm run test:unit` pass.
- [x] 3.2 Run an integration test (`npm run test:integration`) exporting a multi-chapter thesis sample in `paged` + `thesis` preset mode (with cover, frontmatter TOC/LOF, Mermaid diagram, and footnotes) and verify the PDF generates cleanly with zero console/page errors.
