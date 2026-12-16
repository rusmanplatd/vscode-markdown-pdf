# Tasks

## 1. Incremental Workspace Book Index

- [x] 1.1 Extract `findCodeRegions()` from `src/markdown-it-include.ts` into a shared helper module and create pure `BookWorkspaceIndex` in `src/book-workspace-index.ts` tracking per-chapter labels with `(line, character)` ranges, word counts, and `.bib` entry locations; verify incremental per-file updates and word counting with unit tests.
- [x] 1.2 Add the VS Code file-watcher and debounced `onDidChangeTextDocument` (300ms) adapter in `src/book-workspace-index.ts`, keeping indexing dormant when no `book.yaml`, `bibliography`, or `{#...}` labels exist, and setting the `markdownPdf.hasBookManifest` context key; verify `npm run check` passes.

## 2. Book Outline Sidebar View

- [x] 2.1 Create `src/book-tree-view.ts` implementing `vscode.TreeDataProvider` for Front Matter, Parts/Chapters, and Back Matter with per-chapter and total word counts, chapter open-on-click, and inline `Export Book` / `Export Chapter` / `Refresh` actions, and declare the conditional Explorer view (`when: "markdownPdf.hasBookManifest"`) in `package.json`; verify tree model generation with unit tests.

## 3. Cross-Reference & Citation IntelliSense

- [x] 3.1 Create `src/book-language-providers.ts` implementing `CompletionItemProvider` (`@fig:`, `@tbl:`, `@eq:`, `@sec:`, `[@`), `HoverProvider` (resolved label/caption and formatted citation), and `DefinitionProvider` (jump to label line or `.bib` entry), ignoring code regions; verify query logic with unit tests.

## 4. Real-Time Authoring Diagnostics

- [x] 4.1 Create `src/book-diagnostics.ts` scanning open Markdown documents (outside code regions) for unresolved `@fig:`/`@tbl:`/`@eq:`/`@sec:` refs, unknown `[@key]` citations, duplicate labels across chapters, and missing relative images/`include` files, gated by `markdown-pdf.authoring.diagnostics` (default `true`) in `package.json`; verify all diagnostic categories and code-block exclusions with unit tests.

## 5. Extension Wiring & Verification

- [x] 5.1 Wire `BookWorkspaceIndex`, `BookTreeView`, language providers, and diagnostics into `activate()` in `src/extension.ts` with proper disposal via `context.subscriptions`; verify `npm run check`, `npm run build`, and `npm run test:unit` pass.
- [x] 5.2 Run `npm run test:integration` in a workspace with a sample `book.yaml` and `refs.bib` to verify sidebar visibility, completion/definition resolution, and diagnostic updates end to end.
