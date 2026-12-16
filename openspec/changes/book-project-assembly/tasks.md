# Tasks

## 1. Book Manifest Schema & Discovery

- [ ] 1.1 Create `src/book-manifest.ts` with typed `BookManifest` definitions, upward discovery (`markdown-pdf.book.yaml` > `book.yaml`, bounded by workspace root), YAML parsing, and file-existence validation; verify with unit tests covering nested folders, workspace boundaries, precedence, and missing-file errors.
- [ ] 1.2 Extend `resolveDocumentConfig()` in `src/utils.ts` to accept an optional `bookConfig` layer (`VS Code settings < book.yaml < front-matter`), resolving `book.yaml` `styles` and `output` paths relative to the manifest directory; verify with unit tests.

## 2. Multi-File Section Assembly

- [ ] 2.1 Create `src/book-assembler.ts` to assemble `frontmatter`, `mainmatter` (flat chapters and `{ part, chapters }` groups), and `backmatter` into semantic `<section>` blocks with `data-chapter-index`, per-chapter relative image resolution, front-matter stripping, and reserved `toc`/`lof`/`lot`/`bibliography` placeholders; verify with unit tests.
- [ ] 2.2 Implement part-to-chapter heading-level shifting (`h1` -> `h2`, clamped at `h6`) when `parts` are used in `mainmatter`, and single-chapter draft filtering that preserves `data-chapter-index` and part context; verify with unit tests.

## 3. VS Code Commands & Export Integration

- [ ] 3.1 Register `extension.markdown-pdf.exportBook` (`Markdown PDF: Export Book`) and `extension.markdown-pdf.exportChapter` (`Markdown PDF: Export Current Chapter`) in `package.json` and `src/extension.ts`, wiring them into the HTML/PDF export pipeline; verify `npm run check` and `npm run build` succeed.
- [ ] 3.2 Add an end-to-end integration test (or sample book fixture) exercising full-book export from a nested chapter and fast single-chapter draft export, verifying `npm run test:unit` and `npm run test:integration` pass.
