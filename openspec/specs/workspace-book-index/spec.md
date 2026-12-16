# workspace-book-index Specification

## Purpose

Maintains an incremental, in-memory workspace index of `book.yaml` structure, chapter labels/locations, word counts, and bibliography keys that updates quickly on edits while staying dormant when unused.

## Requirements

### Requirement: Lazy activation and incremental per-file re-indexing
The system SHALL build the workspace index only when a `book.yaml` / `markdown-pdf.book.yaml` manifest is present or when an open Markdown file declares a bibliography or labeled cross-reference targets, and SHALL re-index only the modified chapter or bibliography file on debounced document changes.

#### Scenario: Editing a single chapter updates only that chapter's entries
- **WHEN** the user adds `![New Diagram](img/new.png){#fig:new}` in `chapters/02-methods.md`
- **THEN** after the debounce window, `@fig:new` becomes available in the index with its resolved chapter number and source line without re-reading unchanged chapters

#### Scenario: Normal workspace without book or academic files incurs no indexing
- **WHEN** a user opens a workspace with no `book.yaml` and edits a plain Markdown file with no `bibliography` or `{#...}` labels
- **THEN** the workspace index remains idle and does not scan workspace files
