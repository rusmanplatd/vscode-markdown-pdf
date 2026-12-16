# Proposal

## Why

Writing a 100–300 page book or academic thesis spends far more time navigating chapters, recalling figure/table/equation labels, looking up BibTeX keys, and catching broken references than running PDF exports. Without editor feedback, authors only discover a typo in `@fig:arch`, a missing citation key `[@smith2020]`, a duplicate label, or a broken image path after waiting for a full Chromium export. Reusing Phase 2's manifest and Phase 3's indexing engine inside a lightweight, incremental VS Code workspace index brings Book Outline navigation, `@ref`/`@cite` IntelliSense, hover previews, go-to-definition, and live diagnostics directly into the editor with zero overhead for single-file users.

## What Changes

- Introduce an incremental, in-memory `BookWorkspaceIndex` that watches `book.yaml`, chapter `.md` files, and configured `.bib` / CSL-JSON files, re-indexing only the modified file on debounced edits and remaining dormant when no book/academic features are in use.
- Add a conditional **Book Outline** sidebar Tree View (`markdownPdf.hasBookManifest` context key) listing Front Matter, Parts/Chapters, and Back Matter with per-chapter and total word counts plus one-click `Export Book` and `Export Chapter` actions.
- Register VS Code `CompletionItemProvider`, `HoverProvider`, and `DefinitionProvider` for cross-references (`@fig:`, `@tbl:`, `@eq:`, `@sec:`) and citations (`[@key]`, `@key`) across all chapters and bibliography files.
- Register a VS Code `DiagnosticCollection` that flags unresolved cross-references, unknown citation keys, duplicate labels across chapters, and missing relative image or `:[alt](path)` include files while editing (respecting code blocks and inline code).

## Capabilities

### New Capabilities

- `workspace-book-index`: Incremental in-memory indexing of `book.yaml`, chapter labels/word counts, and bibliography keys with debounced file-change updates and lazy activation.
- `book-outline-sidebar`: Conditional Explorer sidebar Tree View displaying book structure, per-chapter and total word counts, chapter navigation, and quick export actions.
- `crossref-citation-intellisense`: Autocomplete, hover preview, and go-to-definition for cross-references (`@fig:`, `@tbl:`, `@eq:`, `@sec:`) and bibliography citations (`[@key]`, `@key`).
- `authoring-diagnostics`: Real-time editor diagnostics for unresolved cross-references, missing citation keys, duplicate labels, and missing relative image/include paths.

### Modified Capabilities

<!-- Purely additive authoring layer on top of Phases 2 and 3. -->

## Impact

- **New modules**: `src/book-workspace-index.ts` (pure indexing + VS Code watcher adapter), `src/book-tree-view.ts`, `src/book-language-providers.ts` (completion, hover, definition), `src/book-diagnostics.ts`.
- **Extension entry point & manifest**: `src/extension.ts` (register providers, tree view, diagnostics, and context key), `package.json` (views, view menus, `markdown-pdf.authoring.diagnostics` toggle).
- **Tests**: Unit tests in `test/unit/` for incremental indexing, word counting, completion/hover/definition queries, and diagnostic detection.
- **Performance & compatibility**: Dormant when no `book.yaml` or bibliography/labels exist; zero impact on single-file Markdown editing or export.
