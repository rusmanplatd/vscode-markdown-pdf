# crossref-citation-intellisense Specification

## Purpose

Delivers editor autocomplete, hover previews, and go-to-definition for cross-references (`@fig:`, `@tbl:`, `@eq:`, `@sec:`) and bibliography citations (`[@key]`, `@key`) across all chapters and bibliography files.

## Requirements

### Requirement: Cross-reference and citation autocomplete
The system SHALL suggest matching labeled targets when typing `@fig:`, `@tbl:`, `@eq:`, or `@sec:` (showing resolved number and caption/heading) and matching bibliography keys when typing `[@` or `@` in a document with a configured bibliography (showing author, year, and title), outside code blocks and inline code.

#### Scenario: Autocompleting a figure reference from another chapter
- **WHEN** the user types `@fig:` in Chapter 4 and Chapter 2 defines `![Pipeline](pipe.png){#fig:pipe}`
- **THEN** completion suggests `fig:pipe` with detail `Figure 2.1: Pipeline`

#### Scenario: Autocompleting a BibTeX citation key
- **WHEN** the user types `[@smi` in a document with `refs.bib` containing `@article{smith2020, author={Jane Smith}, year={2020}, title={Long-Form Markdown}}`
- **THEN** completion suggests `smith2020` with author, year, and title details

### Requirement: Hover preview and Go-to-Definition
The system SHALL display a hover tooltip with the resolved target label/caption (or formatted citation entry) when hovering over a cross-reference or citation key, and SHALL navigate to the defining line in the target chapter or bibliography file on Go-to-Definition (`F12`).

#### Scenario: Navigating to a citation definition in refs.bib
- **WHEN** the user triggers Go-to-Definition on `smith2020` inside `[@smith2020]`
- **THEN** VS Code opens `refs.bib` positioned at the `@article{smith2020` entry
