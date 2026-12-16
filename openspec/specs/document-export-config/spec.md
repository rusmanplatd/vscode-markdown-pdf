# document-export-config Specification

## Purpose

Allows authors to override HTML and PDF export settings per document using YAML front matter while falling back to VS Code workspace settings for unspecified options.

## Requirements

### Requirement: Front-matter overrides for PDF page and layout options
The system SHALL merge supported YAML front-matter keys over VS Code workspace settings for each export, covering `format`, `width`, `height`, `orientation`, `margin` (`top`, `right`, `bottom`, `left`), `displayHeaderFooter`, `headerTemplate`, `footerTemplate`, and `outline`.

#### Scenario: Front matter overrides page format and margins
- **WHEN** a Markdown document specifies `format: Letter` and `margin: { top: "2.5cm", left: "3cm" }` in YAML front matter while workspace settings specify `format: A4` and `margin.bottom: "1cm"`
- **THEN** the exported PDF uses `Letter` page size, `2.5cm` top margin, `3cm` left margin, and retains the workspace `1cm` bottom margin

#### Scenario: Missing or invalid front-matter values fall back safely
- **WHEN** a Markdown document omits a front-matter option or provides a value of an unexpected type (such as a number for `format` or a non-object for `margin`)
- **THEN** the system ignores the invalid front-matter value and falls back to the configured VS Code setting without failing the export

### Requirement: Front-matter overrides for custom stylesheets
The system SHALL allow a document's YAML front matter to specify `styles` (a single path string or an array of path strings) to be loaded in addition to or in place of workspace stylesheets according to `stylesRelativePathFile` rules.

#### Scenario: Document specifies a local stylesheet in front matter
- **WHEN** a Markdown document declares `styles: ["thesis.css"]` in YAML front matter
- **THEN** the exported HTML and PDF include the CSS rules from `thesis.css` resolved relative to the document or workspace

#### Scenario: Document omits front-matter styles
- **WHEN** a Markdown document does not declare `styles` in YAML front matter
- **THEN** the system uses the stylesheets configured in `markdown-pdf.styles` unchanged
