# Proposal

## Why

Writing long-form books and academic theses in `vscode-markdown-pdf` currently hits four immediate blockers even before multi-file project assembly or paged typography: export settings (title, margins, page format, headers/footers, custom styles) cannot be configured per document via YAML front matter, exported PDFs lack clickable heading bookmarks (outline) and real document titles, including chapter files from subdirectories via `:[alt](path)` breaks relative image paths and leaks chapter front matter into the rendered body, and Mermaid initialization runs unconditionally from a remote CDN even when no diagrams exist. Fixing these foundational gaps immediately improves every long document and establishes the clean configuration and include pipeline required for upcoming book/thesis phases.

## What Changes

- Lift YAML front-matter parsing out of `convertMarkdownToHtml()` so resolved per-document settings flow cleanly into Markdown conversion, HTML assembly, and Puppeteer PDF export.
- Support per-document front-matter overrides for `title`, `author`, `format`, `width`, `height`, `orientation`, `margin`, `displayHeaderFooter`, `headerTemplate`, `footerTemplate`, `styles`, and `outline`.
- Add `markdown-pdf.outline` (boolean, default `true`) and wire Puppeteer `page.pdf({ outline })` so exported PDFs include clickable heading bookmarks.
- Populate `<title>` and `<meta name="author">` in `template/template.html` from resolved document metadata instead of hardcoding the source filename.
- Update `markdown-it-include` to strip YAML front matter from included sub-documents and rebase relative Markdown/HTML image paths against each included file's directory.
- Guard Mermaid script injection and initialization so documents without Mermaid diagrams (or exported offline) do not load external CDN scripts or throw `ReferenceError` during rendering.

## Capabilities

### New Capabilities

- `document-export-config`: Layered export configuration that merges VS Code workspace settings with per-document YAML front-matter overrides for HTML and PDF output.
- `pdf-outline-and-metadata`: PDF outline (bookmark) generation and document title/author metadata propagation into exported HTML and PDF files.
- `markdown-include-resolution`: Sub-document transclusion (`:[alt](path)`) that strips included front matter and resolves relative image assets against each included file's directory.
- `offline-mermaid-guard`: Conditional Mermaid loading and safe initialization so exports without diagrams or without network access succeed cleanly.

### Modified Capabilities

<!-- No existing specs in openspec/specs/ yet. -->

## Impact

- **Extension entry point**: `src/extension.ts` (`markdownPdf`, `convertMarkdownToHtml`, `makeHtml`, `exportPdf`, `readStyles`).
- **Utilities**: `src/utils.ts` (`buildPdfOptions`, `buildHtmlViewData`, new config-resolution helpers).
- **Include plugin**: `src/markdown-it-include.ts` (front-matter stripping and relative image path rebasing).
- **Template & configuration**: `template/template.html`, `package.json` (`markdown-pdf.outline` setting).
- **Tests**: New and updated unit tests under `test/unit/`.
- **Backward compatibility**: Fully backward-compatible; documents without the new front-matter keys retain existing behavior, with PDF outline enabled by default.
