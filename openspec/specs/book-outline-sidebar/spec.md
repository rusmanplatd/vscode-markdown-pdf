# book-outline-sidebar Specification

## Purpose

Provides a conditional Explorer sidebar Tree View displaying the `book.yaml` hierarchy, per-chapter and total word counts, chapter navigation, and quick Book/Chapter export actions.

## Requirements

### Requirement: Conditional Book Outline view in Explorer
The system SHALL display a `Book Outline` view in the VS Code Explorer sidebar when a `book.yaml` / `markdown-pdf.book.yaml` manifest is detected in the workspace (`markdownPdf.hasBookManifest == true`), showing Front Matter, Parts/Chapters, and Back Matter in manifest order with per-chapter and total word counts.

#### Scenario: Sidebar displays book chapters with word counts
- **WHEN** a workspace contains `book.yaml` listing `front/abstract.md` (300 words) and `chapters/01-intro.md` (1,200 words)
- **THEN** the Book Outline sidebar lists Front Matter and Main Matter nodes with their chapter word counts and total word count, and clicking a chapter opens it in the editor

#### Scenario: Sidebar stays hidden in non-book workspaces
- **WHEN** a workspace does not contain `book.yaml` or `markdown-pdf.book.yaml`
- **THEN** the `Book Outline` view is hidden from the Explorer sidebar

### Requirement: Quick export actions from the Book Outline
The system SHALL expose toolbar and item actions on the Book Outline view to trigger `Export Book` and `Export Current Chapter` directly from the sidebar.

#### Scenario: Exporting a chapter from the sidebar
- **WHEN** a user clicks the chapter export action on `chapters/02-methods.md` in the Book Outline view
- **THEN** the extension exports Chapter 2 using fast draft mode with its book numbering and styling
