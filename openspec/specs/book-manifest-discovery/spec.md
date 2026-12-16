# book-manifest-discovery Specification

## Purpose

Discovers, parses, and validates a `book.yaml` or `markdown-pdf.book.yaml` project manifest from any open chapter file and merges book-level defaults into the export configuration layer.

## Requirements

### Requirement: Upward manifest discovery within workspace bounds
The system SHALL locate the nearest `markdown-pdf.book.yaml` or `book.yaml` by walking upward from the active Markdown file's directory, stopping at the enclosing VS Code workspace folder root (or filesystem root if no workspace folder is open). When both filenames exist in the same directory, `markdown-pdf.book.yaml` SHALL take precedence.

#### Scenario: Manifest found from a nested chapter file
- **WHEN** the active editor is `project/chapters/02-methods.md` and `project/book.yaml` exists
- **THEN** the system resolves `project/book.yaml` as the book manifest and uses `project/` as the book root directory

#### Scenario: Discovery stops at workspace boundary
- **WHEN** no `book.yaml` or `markdown-pdf.book.yaml` exists inside the workspace folder, even if one exists in a parent directory outside the workspace
- **THEN** discovery returns no manifest and reports a clear user-facing error for book export commands

### Requirement: Manifest parsing and schema validation
The system SHALL parse YAML manifests containing metadata (`title`, `subtitle`, `author`, `date`, `lang`), `output` (optional output filename/path), `layout` / `pdf` defaults, `styles`, and `sections` (`frontmatter`, `mainmatter`, `backmatter`), and SHALL report actionable validation errors when required fields are malformed or referenced section files do not exist.

#### Scenario: Missing chapter file in manifest
- **WHEN** `book.yaml` lists `chapters/99-missing.md` under `sections.mainmatter` and that file does not exist on disk
- **THEN** export aborts before launching Chromium and displays an error naming the missing path and manifest location

#### Scenario: Config precedence with workspace settings and chapter front matter
- **WHEN** workspace settings define `format: A4`, `book.yaml` defines `format: Letter` and `margin.left: "3.5cm"`, and a chapter's front matter defines `margin.left: "2cm"` during single-chapter draft export
- **THEN** full-book export uses `Letter` and `3.5cm` left margin, while chapter draft export applies `VS Code settings < book.yaml < chapter front-matter`
