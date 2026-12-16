# generated-document-lists Specification

## Purpose

Generates semantic Table of Contents (`[[TOC]]`), List of Figures (`[[LOF]]`), and List of Tables (`[[LOT]]`) navigation structures from the Pass-1 document index so both HTML exports and Paged.js page-number counters work seamlessly.

## Requirements

### Requirement: Automatic Table of Contents generation
The system SHALL replace `[[TOC]]` markers (and `toc` entries in `book.yaml`) with a nested `<nav class="toc">` list of heading entries up to the configured `tocDepth` (default `3`), where each entry links to the heading's deterministic `id` via `<a href="#<id>">`.

#### Scenario: TOC respects configured depth and section numbers
- **WHEN** a document has `tocDepth: 2`, `sectionNumbers: true`, headings `# Intro`, `## Scope`, `### Details`, and a `[[TOC]]` marker at the top
- **THEN** `<nav class="toc">` includes `1. Intro` and `1.1 Scope` with matching `#id` links and excludes `### Details`

### Requirement: Automatic List of Figures and List of Tables generation
The system SHALL replace `[[LOF]]` / `lof` and `[[LOT]]` / `lot` markers with `<nav class="lof">` and `<nav class="lot">` lists containing every numbered figure and table in document order, each linking to its element `id`.

#### Scenario: Book front matter includes LOF and LOT before chapters
- **WHEN** `book.yaml` places `lof` and `lot` in `sections.frontmatter` and Chapters 1–3 define labeled figures and tables
- **THEN** `<nav class="lof">` and `<nav class="lot">` list all figures and tables across Chapters 1–3 in order with their resolved numbers and captions
