# Tasks

## 1. Document Export Configuration Layer

- [x] 1.1 Add `resolveDocumentConfig()` in `src/utils.ts` to merge VS Code settings with YAML front-matter overrides (`title`, `author`, `format`, `width`, `height`, `orientation`, `margin`, `displayHeaderFooter`, `headerTemplate`, `footerTemplate`, `styles`, `outline`), ignoring malformed types safely, and verify with unit tests in `test/unit/`.
- [x] 1.2 Lift `parseFrontMatter()` into `markdownPdf()` in `src/extension.ts` and thread the resolved configuration through `convertMarkdownToHtml()`, `makeHtml()`, `readStyles()`, and `exportPdf()`; verify `npm run check` and `npm run test:unit` pass.

## 2. PDF Outline & Document Metadata

- [x] 2.1 Add `markdown-pdf.outline` (boolean, default `true`) to `package.json` configuration properties and forward `outline` in `buildPdfOptions()` in `src/utils.ts`; verify with unit tests covering default `true` and front-matter `outline: false`.
- [x] 2.2 Update `buildHtmlViewData()` in `src/utils.ts` and `template/template.html` to HTML-escape `title` and emit `<meta name="author" content="...">` when `author` is provided; verify with unit tests covering special characters, missing metadata, and fallback to file basename.

## 3. Include Front-Matter Stripping & Relative Image Rebasing

- [x] 3.1 Update `replaceIncludes()` in `src/markdown-it-include.ts` to strip leading YAML front matter from included files (preserving in-body `---` thematic breaks) and verify with unit tests in `test/unit/`.
- [x] 3.2 Update `replaceIncludes()` in `src/markdown-it-include.ts` to rebase relative Markdown image destinations and HTML `<img src="...">` paths outside `findCodeRegions()` spans from each included file's directory to the root directory (skipping URLs, data URIs, and absolute paths), and verify with unit tests covering nested subdirectories, image titles, angle-bracket paths, and code blocks.

## 4. Conditional & Offline-Safe Mermaid Rendering

- [x] 4.1 Update `buildHtmlViewData()` in `src/utils.ts` and `template/template.html` so the Mermaid `<script>` tag and initialization block are omitted when the rendered HTML has no Mermaid containers, and guarded with `typeof mermaid !== 'undefined'` when present; verify with unit tests for both Mermaid and non-Mermaid HTML inputs.

## 5. End-to-End Verification

- [x] 5.1 Run `npm run check`, `npm run build`, and `npm run test:unit` to verify all unit tests and TypeScript compilation succeed with no regressions.
- [x] 5.2 Run `npm run test:integration` (or export a multi-chapter sample fixture with front-matter overrides, subdirectory images, and outline enabled) to confirm end-to-end HTML/PDF generation succeeds cleanly.
