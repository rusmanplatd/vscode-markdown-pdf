# pdf-outline-and-metadata Specification

## Purpose

Provides clickable PDF heading bookmarks (outline) and propagates document title and author metadata into exported HTML and PDF outputs.

## Requirements

### Requirement: Configurable PDF outline generation
The system SHALL provide a `markdown-pdf.outline` boolean setting (defaulting to `true`) and pass the resolved outline preference (after front-matter override) to PDF generation so headings produce clickable PDF bookmarks.

#### Scenario: Default export includes PDF outline
- **WHEN** a user exports a Markdown document with headings to PDF without changing `markdown-pdf.outline`
- **THEN** PDF generation runs with outline enabled and produces clickable bookmarks matching the document's heading hierarchy

#### Scenario: Front matter disables PDF outline for a single document
- **WHEN** workspace setting `markdown-pdf.outline` is `true` and a document sets `outline: false` in YAML front matter
- **THEN** PDF generation runs with outline disabled for that document

### Requirement: Document title and author metadata propagation
The system SHALL populate the HTML `<title>` element from front-matter `title` when provided (falling back to the source file basename) and emit `<meta name="author" content="...">` when front-matter `author` is a non-empty string, properly HTML-escaped.

#### Scenario: Document specifies title and author in front matter
- **WHEN** a Markdown document declares `title: "My PhD Thesis"` and `author: "Jane Doe"` in YAML front matter
- **THEN** the generated HTML contains `<title>My PhD Thesis</title>` and `<meta name="author" content="Jane Doe">`, and print headers using `<span class="title"></span>` render `"My PhD Thesis"`

#### Scenario: Document omits title and author
- **WHEN** a Markdown document has no `title` or `author` in YAML front matter
- **THEN** `<title>` falls back to the source file basename and no empty author meta tag is emitted
