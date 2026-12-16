# Proposal

## Why

Managing a 100–300 page book or thesis with manual `:[alt](file.md)` includes forces authors to keep a monolithic root Markdown file open just to export, provides no semantic distinction between front matter, main chapters, parts, and appendices, and offers no fast way to preview a single chapter with accurate chapter numbering and book styling. Introducing a lightweight `book.yaml` project manifest and dedicated Book/Chapter export commands turns multi-chapter writing into a first-class workflow while remaining completely opt-in for single-file users.

## What Changes

- Define a `book.yaml` (or `markdown-pdf.book.yaml`) project manifest schema supporting book metadata (`title`, `subtitle`, `author`, `date`, `lang`), layout/export defaults, and structured `sections` (`frontmatter`, `mainmatter` with flat chapters or `parts`, and `backmatter`).
- Implement workspace manifest discovery that walks upward from the active Markdown file to the workspace folder root so authors can trigger book exports from any chapter file.
- Assemble multi-file books into semantic HTML `<section>` wrappers (`frontmatter`, `part`, `chapter`, `appendix`, `backmatter`) with per-file relative image resolution, stripped chapter front matter, automatic chapter page breaks, and heading-level shifting when `parts` are used so PDF outlines nest cleanly.
- Add VS Code commands `Markdown PDF: Export Book` and `Markdown PDF: Export Current Chapter` (fast draft mode that computes full-book chapter indexing in Node while rendering only the active chapter in Chromium).
- Integrate `book.yaml` defaults into the layered config resolution introduced in Phase 1 (`VS Code settings < book.yaml < chapter front-matter`).

## Capabilities

### New Capabilities

- `book-manifest-discovery`: Discovering, parsing, and validating `book.yaml` / `markdown-pdf.book.yaml` from any file in a book project and merging book-level export defaults over workspace settings.
- `book-section-assembly`: Assembling front matter, parts/chapters, and back matter into semantic HTML `<section>` containers with per-file asset rebasing, chapter metadata attributes, and optional part-to-chapter heading nesting.
- `book-export-commands`: Commands for exporting an entire book from any open chapter file and exporting the active chapter as a fast draft that preserves book numbering and styling.

### Modified Capabilities

<!-- Extends Phase 1 config layering without changing single-file behavior. -->

## Impact

- **New modules**: `src/book-manifest.ts` (schema parsing, validation, discovery), `src/book-assembler.ts` (multi-file assembly, semantic wrappers, draft filtering).
- **Extension entry point**: `src/extension.ts` (register `exportBook` and `exportChapter` commands; integrate book config layer into `markdownPdf`).
- **Extension manifest**: `package.json` (new commands and command palette / editor context menu entries).
- **Tests**: Unit tests in `test/unit/` for manifest discovery, validation, assembly, part heading shifting, and draft mode.
- **Backward compatibility**: Fully opt-in; workspaces without `book.yaml` behave identically to single-file exports.
