# Design

## Context

See `proposal.md` for motivation and scope. Phase 2 (`book-project-assembly`) emits semantic `<section class="cover|frontmatter|part|chapter|appendix|backmatter">` containers, and Phase 3 (`academic-markdown-engine`) emits `<nav class="toc|lof|lot">` links and `<span class="footnote">` hooks. Phase 4 consumes those exact DOM hooks inside Puppeteer via a locally bundled Paged.js polyfill and layered CSS presets.

## Goals / Non-Goals

**Goals:**
- Deliver true book/thesis print pagination inside the existing Puppeteer Chromium instance with zero external binaries and 100% offline operation.
- Guarantee deterministic execution order: `document.fonts.ready` -> Mermaid SVG render -> `PagedPolyfill.preview()` -> `page.pdf()`.
- Keep `layout.engine: "standard"` as the default so single-file exports incur zero Paged.js overhead.
- Allow user stylesheets (`styles`) to cleanly override any rule in the built-in presets (`thesis`, `book`, `novel`) via predictable CSS cascade order.

**Non-Goals:**
- Real-time live Paged.js preview inside the VS Code Markdown Preview pane (exports only; fast feedback uses Phase 2's `Export Current Chapter`).
- Supporting external typesetting engines (Typst, WeasyPrint, XeLaTeX).

## Decisions

### 1. Disable Paged.js auto-start and drive pagination explicitly from Puppeteer
- **Choice**: Inject `<script>window.PagedConfig = { auto: false };</script>` before loading the local `paged.polyfill.js` script. Inside `exportPdf()` in `src/extension.ts`, after `page.goto()`, call `page.evaluate()` to:
  1. `await document.fonts.ready;`
  2. If Mermaid diagrams exist and `typeof mermaid !== 'undefined'`, `await mermaid.run();`
  3. `await window.PagedPolyfill.preview();`
  Then call `page.pdf({ path, preferCSSPageSize: true, displayHeaderFooter: false, printBackground, outline, pageRanges, timeout: 0 })`.
- **Rationale**: Paged.js auto-start races with Mermaid SVG rendering and webfont loading, causing broken page splits and clipped diagrams. Explicit Puppeteer orchestration makes pagination 100% deterministic and surfaces JS errors cleanly to the extension logger.
- **Alternative considered**: Running `pagedjs-cli` as a child process. Rejected because `vscode-markdown-pdf` already manages its own Chromium resolver and Puppeteer instance; reusing it avoids duplicate browsers and honors user `executablePath` / proxy settings.

### 2. CSS Cascade & `@page` Variable Injection
- **Choice**: Load stylesheets in strict order:
  1. Default VS Code/markdown-pdf base styles (omitted or slimmed in `paged` mode when a preset is active so screen-oriented `body { padding: 0 12px }` doesn't fight `@page` margins)
  2. `styles/presets/paged-base.css` (shared `@page` mechanics, `target-counter()`, `@footnote`, break hygiene)
  3. `styles/presets/<preset>.css` (`thesis.css` | `book.css` | `novel.css`)
  4. Generated inline `<style>` mapping `book.yaml` / front-matter `format`, `margins` (`top`, `bottom`, `inner`, `outer`), and `duplex` into `@page` CSS rules
  5. User `styles` (highest precedence)
- **Rationale**: Users can tweak page size/margins in YAML without writing CSS, or drop in a 10-line `university.css` override without fighting specificity.

### 3. Automatic footnote mode coupling
- **Choice**: When `resolvedConfig.layout.engine === 'paged'`, automatically set Phase 3's `footnoteMode = 'paged'` (inline `<span class="footnote">`) unless explicitly overridden to `'endnote'`.
- **Rationale**: Authors write standard `[^1]` Markdown once and get bottom-of-page footnotes automatically in paged mode.

## Risks / Trade-offs

- **Paged.js performance on very large books (250+ pages)** -> JS pagination can take 15–40 seconds. Mitigation: Puppeteer already runs with `timeout: 0` (`page.setDefaultTimeout(0)`), progress notification stays visible, and Phase 2's `Export Current Chapter` provides a ~1–2s draft loop.
- **Paged.js edge cases with giant unsplittable blocks (tall images, wide tables, long `<pre>` blocks)** -> `break-inside: avoid` on elements taller than a page can cause blank pages or overflow. Mitigation: `paged-base.css` constrains `img { max-height: 85vh; object-fit: contain; }`, avoids `break-inside: avoid` on `pre` and `table` (keeping it only on `figure`, `tr`, `.equation`, and `.callout`), and sets `thead { display: table-header-group; }`.
- **VSIX packaging of `paged.polyfill.js`** -> Must ensure `.vscodeignore` includes the bundled `paged.polyfill.js` asset and `styles/presets/*.css` in the packaged extension. Mitigation: copy/verify asset paths in the build script and add a unit test asserting preset & polyfill files exist.
