# bibtex-csl-citations Specification

## Purpose

Formats academic citations (`[@key]`, `@key`, `[-@key]`) and bibliographies from BibTeX (`.bib`) and CSL-JSON files using built-in or custom CSL styles without requiring external CLI tools.

## Requirements

### Requirement: BibTeX and CSL-JSON bibliography loading
The system SHALL load one or more `.bib` or `.json` (CSL-JSON) bibliography files configured via `book.yaml`, front matter (`bibliography`), or workspace settings, resolved relative to the book root or active document.

#### Scenario: Loading a local BibTeX file
- **WHEN** a document specifies `bibliography: refs.bib` and `csl: ieee` and cites `[@smith2020; @doe2021]`
- **THEN** the system formats the in-text citation according to IEEE style (e.g. `[1], [2]` or `[1, 2]`) and generates matching formatted entries for `smith2020` and `doe2021`

### Requirement: In-text citation syntax variants
The system SHALL support parenthetical citations (`[@key]`, `[@k1; @k2, p. 42]`), narrative citations (`@key`), and suppress-author citations (`[-@key]`) outside code blocks and inline code, without conflicting with cross-reference prefixes (`@fig:`, `@tbl:`, `@eq:`, `@sec:`) or email addresses.

#### Scenario: Narrative and parenthetical citations with locators
- **WHEN** a paragraph contains `@smith2020 argues this point [@doe2021, pp. 10-12].` with APA style
- **THEN** the output renders `Smith (2020) argues this point (Doe, 2021, pp. 10–12).` and does not treat `user@example.com` as a citation

### Requirement: Bibliography placement and missing-key diagnostics
The system SHALL render the formatted `<section class="bibliography">` at the `[[BIBLIOGRAPHY]]` marker (or `bibliography` entry in `book.yaml`), or append it at the end of the document if citations exist without an explicit marker; missing citation keys SHALL emit a visible warning marker and log a warning without aborting export.

#### Scenario: Missing citation key does not crash export
- **WHEN** a document cites `[@unknown2025]` which is not present in `refs.bib`
- **THEN** export completes, renders a visible missing-citation indicator, and logs a warning identifying `unknown2025`
