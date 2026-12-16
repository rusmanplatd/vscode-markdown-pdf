# book-pagination-rules Specification

## Purpose

Defines the CSS Paged Media pagination behaviors for long books and theses: named page groups, Roman-to-Arabic page numbering, running headers, duplex binding margins, real TOC/LOF/LOT page numbers, and page-bottom footnotes.

## Requirements

### Requirement: Named page groups and Roman-to-Arabic numbering
The system SHALL style `<section class="cover">`, `<section class="frontmatter">`, `<section class="chapter">`, and `<section class="backmatter">` via CSS named `@page` rules so cover pages suppress headers/page numbers, front matter uses lowercase Roman numerals (`i, ii, iii`), and main matter resets the page counter to Arabic `1` at the first chapter.

#### Scenario: Thesis front matter and main matter page numbering
- **WHEN** a book with cover, abstract (`frontmatter`), and Chapter 1 (`mainmatter`) is exported in `paged` mode
- **THEN** the cover page displays no page number, the abstract displays lowercase Roman numerals, and Chapter 1 starts on Arabic page `1`

### Requirement: Running headers, duplex margins, and real TOC page numbers
The system SHALL support dynamic running headers populated from the current chapter title (`string-set`), optional duplex `:left` / `:right` binding margins (`layout.duplex: true`), dotted-leader `target-counter(attr(href), page)` page numbers inside `<nav class="toc">`, `<nav class="lof">`, and `<nav class="lot">`, and bottom-of-page footnote areas (`@footnote`).

#### Scenario: TOC entries display computed physical page numbers
- **WHEN** a `paged` book contains `<nav class="toc">` linking to Chapter 2 (`#chapter-2`)
- **THEN** Paged.js computes and renders the actual physical page number of Chapter 2 next to the TOC entry

#### Scenario: Duplex mode alternates inner/outer margins and running headers
- **WHEN** `layout.duplex` is `true` in `paged` mode
- **THEN** `:left` (verso) and `:right` (recto) pages apply mirrored inner binding margins and alternating running headers (book title on left pages, chapter title on right pages)
