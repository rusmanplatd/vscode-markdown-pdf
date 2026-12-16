# Design

## Context

See `proposal.md` for motivation and scope. Phase 2 (`book-project-assembly`) provides `src/book-manifest.ts` and Phase 3 (`academic-markdown-engine`) provides `src/academic-index.ts` and `src/citations.ts`. Phase 5 wires those pure-TypeScript indexers into VS Code's native editor APIs (`TreeDataProvider`, `CompletionItemProvider`, `HoverProvider`, `DefinitionProvider`, `DiagnosticCollection`) without introducing a separate Language Server Protocol process.

## Goals / Non-Goals

**Goals:**
- Keep core indexing, word counting, completion filtering, and diagnostic scanning in pure TypeScript modules unit-testable under `tsx --test` without `vscode`.
- Re-index incrementally on edits (debounced ~300ms) so typing in a 200-page book stays lag-free.
- Keep the extension completely zero-overhead for non-book / non-academic Markdown workspaces.

**Non-Goals:**
- Running a separate LSP server process.
- Live Paged.js WYSIWYG preview inside VS Code's Markdown Preview pane.
- Automated BibTeX entry fetching from DOI/arXiv (can be explored separately later).

## Decisions

### 1. Pure core index + thin VS Code adapter (`src/book-workspace-index.ts`)
- **Choice**: Split `BookWorkspaceIndex` into a pure in-memory store (`Map<filePath, ChapterIndexEntry>` + `Map<bibPath, BibEntryWithLine>`) and a thin VS Code watcher wrapper that subscribes to `onDidChangeTextDocument` (debounced 300ms), `onDidSaveTextDocument`, and `createFileSystemWatcher` for `book.yaml` / `*.bib`.
- **Rationale**: Keeps unit tests fast and deterministic while avoiding full-book reparsing on every keystroke. When a single chapter changes, only that chapter's tokens and word count are recomputed, and numbering across chapters is recalculated in <5ms from cached per-chapter counts.
- **Alternative considered**: Full LSP server (`vscode-languageserver`). Rejected because it adds IPC overhead, build complexity, and duplicate bundling for a set of features that run in milliseconds in-process.

### 2. BibTeX line-number indexing for Go-to-Definition
- **Choice**: Alongside loading formatted citation data via `src/citations.ts`, run a lightweight line scanner over `.bib` files (`/^@\w+\s*\{\s*([^,\s]+)\s*,/gm`) to record exact `(line, character)` positions for each BibTeX key.
- **Rationale**: `citation-js` parses entries into CSL-JSON without preserving source line numbers; a 10-line regex scanner gives instant `F12` Go-to-Definition into `.bib` files.

### 3. Code-region awareness in diagnostics and completions
- **Choice**: Reuse `findCodeRegions()` (extracted to a shared helper from `src/markdown-it-include.ts`) so diagnostics and completions ignore fenced code blocks and inline code spans consistently across the whole codebase.
- **Rationale**: Eliminates duplicate fence/backtick scanners and prevents false-positive squiggles inside documentation examples.

### 4. Conditional sidebar visibility via context key
- **Choice**: Set `vscode.commands.executeCommand('setContext', 'markdownPdf.hasBookManifest', true|false)` whenever workspace folders or `book.yaml` files change, and gate the `Book Outline` view on `when: "markdownPdf.hasBookManifest"`.
- **Rationale**: Keeps the VS Code Explorer clean for users who only export occasional standalone Markdown files.

## Risks / Trade-offs

- **Multi-root workspaces with multiple books** -> A workspace may contain two independent `book.yaml` folders. Mitigation: key `BookWorkspaceIndex` by `bookRootDir`, resolve the active editor's enclosing book via Phase 2's upward discovery, and render each discovered book as a top-level root node in the Book Outline view.
- **Large `.bib` files (5,000+ entries)** -> Loading/formatting thousands of entries synchronously could stall completion. Mitigation: cache parsed `.bib` entries by file mtime/version and return raw BibTeX metadata (`author`, `year`, `title`) for completion items, formatting full CSL strings lazily on hover.
