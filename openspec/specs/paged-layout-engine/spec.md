# paged-layout-engine Specification

## Purpose

Executes a locally bundled Paged.js CSS Paged Media engine inside Puppeteer when `layout.engine` is set to `"paged"`, coordinating diagram and font rendering before pagination and exporting via CSS-controlled page sizes.

## Requirements

### Requirement: Opt-in paged layout engine
The system SHALL support a `layout.engine` option (`"standard"` default or `"paged"`) configurable via VS Code settings (`markdown-pdf.layout.engine`), `book.yaml`, or front matter. When set to `"standard"`, existing Puppeteer `page.pdf()` behavior SHALL remain unchanged.

#### Scenario: Standard mode remains the default
- **WHEN** a user exports a document without setting `layout.engine`
- **THEN** the extension does not inject Paged.js and exports using standard Chromium `page.pdf()` options

#### Scenario: Paged mode uses bundled offline polyfill and CSS page size
- **WHEN** `layout.engine` is set to `"paged"`
- **THEN** the extension injects the locally bundled Paged.js polyfill (requiring no network access), runs pagination inside Chromium, and invokes `page.pdf()` with `preferCSSPageSize: true` and `displayHeaderFooter: false`

### Requirement: Deterministic async synchronization before pagination
The system SHALL wait for `document.fonts.ready` and any Mermaid diagram rendering to complete before triggering Paged.js pagination (`PagedPolyfill.preview()`), and SHALL wait for pagination completion before printing to PDF.

#### Scenario: Book with Mermaid diagrams paginates accurately
- **WHEN** a document in `paged` mode contains Mermaid diagrams
- **THEN** Mermaid renders its SVGs before Paged.js calculates page breaks, and the final PDF contains rendered diagrams without clipped or overlapping page boundaries
