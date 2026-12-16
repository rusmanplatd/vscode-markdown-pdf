# book-export-commands Specification

## Purpose

Exposes VS Code commands to compile an entire book from any open chapter file and to export the active chapter as a fast draft while preserving its book chapter index and styling.

## Requirements

### Requirement: Export Full Book command from any chapter
The system SHALL provide a `Markdown PDF: Export Book` command (`extension.markdown-pdf.exportBook`) that discovers the enclosing `book.yaml`, assembles all configured sections, and exports the complete book to the configured output path (defaulting to `<book-root>/<slug-or-folder-name>.pdf` or `output` in `book.yaml`).

#### Scenario: Author exports book while editing Chapter 3
- **WHEN** the active editor is `chapters/03-results.md` and the user runs `Markdown PDF: Export Book`
- **THEN** the extension compiles all sections defined in `book.yaml` into a single PDF (or configured output format) without requiring the user to switch files

### Requirement: Export Current Chapter fast draft command
The system SHALL provide a `Markdown PDF: Export Current Chapter` command (`extension.markdown-pdf.exportChapter`) that reads `book.yaml` to determine the active chapter's true chapter number, part context, and book styling, and renders only the active chapter through Puppeteer.

#### Scenario: Fast draft export of Chapter 3 preserves numbering and styles
- **WHEN** the active editor is `chapters/03-results.md` (the 3rd entry in `sections.mainmatter`) and the user runs `Markdown PDF: Export Current Chapter`
- **THEN** the exported PDF contains only Chapter 3, carries `data-chapter-index="3"` and book stylesheets/margins from `book.yaml`, and completes without rendering other chapters in Chromium

#### Scenario: Current file is not listed in book.yaml
- **WHEN** the user runs `Markdown PDF: Export Current Chapter` on a Markdown file not listed in `book.yaml`
- **THEN** the extension warns the user and falls back to exporting that file using book-level styles/defaults without a chapter index
