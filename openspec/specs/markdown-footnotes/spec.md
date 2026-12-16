# markdown-footnotes Specification

## Purpose

Parses standard Markdown footnote references and definitions (`[^id]` and `[^id]: ...`) and renders them as endnotes in standard mode or inline footnote elements for page-bottom placement in paged mode.

## Requirements

### Requirement: Footnote parsing and rendering in standard mode
The system SHALL parse inline footnote references (`[^label]`), multi-line footnote definitions (`[^label]: ...`), and inline footnotes (`^[text]`), rendering numbered superscript links in the body and an ordered `<section class="footnotes">` list at the end of the document (or chapter) in standard mode.

#### Scenario: Basic footnote reference and definition
- **WHEN** a document contains `Claim text[^1].` and `[^1]: Supporting note.` in standard layout mode
- **THEN** the rendered HTML displays a linked superscript marker in the paragraph and renders `Supporting note.` inside `<section class="footnotes">` with bidirectional anchor IDs

#### Scenario: Footnotes work under GFM sanitization
- **WHEN** `markdown-pdf.sanitize` is set to the default `"gfm"`
- **THEN** plugin-generated footnote elements and links render intact without triggering sanitization warnings

### Requirement: Paged-mode inline footnote hooks
The system SHALL support rendering footnote bodies inline as `<span class="footnote">...</span>` at the reference site when paged layout mode is active so CSS Paged Media (`float: footnote`) can place footnotes at the bottom of the corresponding page.

#### Scenario: Footnote emitted for paged layout
- **WHEN** a document with `Claim[^note].` and `[^note]: Page-bottom note.` is rendered with paged footnote mode enabled
- **THEN** the HTML places `<span class="footnote">Page-bottom note.</span>` inline at the reference site and omits the end-of-document `<section class="footnotes">` block
