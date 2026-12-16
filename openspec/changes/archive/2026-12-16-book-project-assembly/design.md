# Design

## Context

See `proposal.md` for motivation and scope. Phase 1 (`long-form-foundation`) introduces `resolveDocumentConfig()` in `src/utils.ts` and front-matter stripping + image rebasing in `src/markdown-it-include.ts`. Phase 2 builds directly on those primitives by introducing a multi-file `book.yaml` manifest and two new commands while keeping all manifest/assembly logic pure TypeScript and unit-testable outside VS Code.

## Goals / Non-Goals

**Goals:**
- Provide a clean, human-editable `book.yaml` schema that covers both academic theses (`frontmatter` / `mainmatter` / `backmatter`) and multi-part books (`parts`).
- Keep `src/book-manifest.ts` and `src/book-assembler.ts` free of `vscode` imports so they run under `npm run test:unit` (`tsx --test`).
- Support fast single-chapter drafts (`Export Current Chapter`) by running lightweight book-level indexing in Node while restricting Chromium rendering to the active chapter.
- Emit semantic `<section>` hooks (`frontmatter`, `part`, `chapter`, `appendix`, `backmatter`, `data-chapter-index`) that Phase 3 (academic numbering) and Phase 4 (Paged.js `@page` named pages) consume directly.

**Non-Goals:**
- Parsing citations, footnotes, cross-references, or generating TOC/LOF/LOT (Phase 3—Phase 2 simply recognizes placeholder tokens like `toc`, `lof`, `lot`, `bibliography` in `sections` and reserves clean extension hooks for them).
- Paged.js pagination or CSS presets (Phase 4).
- VS Code sidebar Book Tree View (Phase 5).

## Decisions

### 1. Manifest format and discovery (`src/book-manifest.ts`)
- **Choice**: YAML (`js-yaml`, already a runtime dependency in `package.json`) with filenames `markdown-pdf.book.yaml` (highest priority) or `book.yaml`. Walk up directories from `path.dirname(activeFile)` until `workspaceRoot`.
- **Rationale**: Zero new dependencies; `book.yaml` is ergonomic while `markdown-pdf.book.yaml` avoids collisions in polyglot repos (e.g., mdBook/Jupyter Book).
- **Alternative considered**: Storing book structure in `.vscode/settings.json`. Rejected because book structure is portable document content that belongs in version control alongside chapters, not editor settings.

### 2. Per-chapter Markdown rendering vs. raw string concatenation (`src/book-assembler.ts`)
- **Choice**: Parse/render each chapter file individually with its own `chapterDir` (rebasing relative images/includes via Phase 1 helpers), then wrap each chapter's rendered HTML in `<section class="..." data-source="..." data-chapter-index="...">`—while exposing a unified token/AST hook so Phase 3's two-pass cross-reference engine can scan all chapters before final rendering.
- **Rationale**: Prevents one chapter's unclosed fence or HTML tag from corrupting subsequent chapters, guarantees exact per-chapter relative path resolution, and cleanly isolates `Export Current Chapter` rendering.
- **Alternative considered**: Concatenating all chapter `.md` files into one giant string before parsing. Rejected because it loses clean section boundaries and makes single-chapter draft filtering fragile.

### 3. Heading-level shifting when `parts` are present
- **Choice**: When `sections.mainmatter` contains `{ part, chapters }` entries, render the part title as `<h1 class="part-title">` and shift headings inside its chapters by `+1` level (clamped at `<h6>`). When `mainmatter` is a flat list of chapters, keep chapter headings unshifted (`<h1>`).
- **Rationale**: Ensures Chromium's `outline: true` PDF bookmark tree nests `Part -> Chapter -> Section` accurately without forcing authors to write `##` for chapter titles in their `.md` files.

### 4. Reserved built-in section keywords
- **Choice**: Recognize reserved keywords `toc`, `lof`, `lot`, and `bibliography` inside `sections.frontmatter` / `sections.backmatter` as structured placeholders (`<section class="generated-toc">[[TOC]]</section>`, etc.).
- **Rationale**: Keeps the `book.yaml` schema stable across Phases 2, 3, and 4—Phase 2 validates them without error (no-op or placeholder comment until Phase 3 populates them).

## Risks / Trade-offs

- **Unresolved cross-file links in chapter draft mode** -> In Phase 2 (before Phase 3's cross-reference engine), links to headings in other chapters won't have targets in a single-chapter PDF. Mitigation: Phase 3's Pass-1 index resolves the label text (e.g. "Figure 1.2") even when the target chapter is omitted from Chromium rendering.
- **Relative `styles` paths in `book.yaml`** -> Must resolve relative to the directory containing `book.yaml`, not the currently open chapter file. Mitigation: resolve `book.yaml` `styles` and `output` paths against `bookRootDir` during manifest loading.
