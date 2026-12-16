# markdown-include-resolution Specification

## Purpose

Ensures sub-document transclusion via `:[alt](path)` preserves each included chapter's relative image references and strips per-chapter YAML front matter before splicing into the parent document.

## Requirements

### Requirement: Strip YAML front matter from included sub-documents
The system SHALL remove leading YAML front matter (`--- ... ---`) from any Markdown file included via `:[alt](path)` before inserting its body into the parent document.

#### Scenario: Included chapter contains YAML front matter
- **WHEN** a parent document includes `:[ch1](chapters/01-intro.md)` and `01-intro.md` begins with a `---` YAML front-matter block
- **THEN** the front-matter block is stripped and only the chapter's Markdown body is rendered in the output

#### Scenario: Included file has a thematic break later in the body
- **WHEN** an included file has no leading front matter but contains `---` horizontal rules in its body
- **THEN** all horizontal rules in the body are preserved intact

### Requirement: Rebase relative image paths in included sub-documents
The system SHALL rewrite relative image paths inside included sub-documents (both Markdown `![alt](path)` and raw HTML `<img src="path">`, outside fenced and inline code regions) so they resolve relative to the included file's directory rather than the root document's directory.

#### Scenario: Included chapter references a sibling image
- **WHEN** `book.md` includes `:[ch2](chapters/02-methods.md)` and `02-methods.md` contains `![Pipeline](img/pipe.png)`
- **THEN** the image resolves to `chapters/img/pipe.png` in the exported HTML/PDF

#### Scenario: Absolute URLs, data URIs, and code blocks are untouched
- **WHEN** an included file contains `![web](https://example.com/a.png)`, `![inline](data:image/png;base64,...)`, or `![example](img/a.png)` inside a fenced code block or inline code span
- **THEN** those references are left unmodified
