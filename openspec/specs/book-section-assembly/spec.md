# book-section-assembly Specification

## Purpose

Assembles multi-file book sections (front matter, flat chapters or grouped parts, and back matter) into a single HTML document with semantic section wrappers, per-chapter relative asset resolution, and clean PDF outline hierarchy.

## Requirements

### Requirement: Semantic section wrapping for frontmatter, mainmatter, and backmatter
The system SHALL wrap each assembled file in a semantic `<section>` element carrying its structural role (`class="frontmatter"`, `class="chapter"`, `class="appendix"`, `class="backmatter"`) and sequential index attributes (such as `data-chapter-index="1"`), inserting chapter page-break boundaries between sections.

#### Scenario: Standard thesis assembly with front, main, and back matter
- **WHEN** `book.yaml` defines `frontmatter: [front/cover.md, front/abstract.md]`, `mainmatter: [ch1.md, ch2.md]`, and `backmatter: [back/appendix-a.md]`
- **THEN** the assembled HTML contains ordered `<section>` elements for each group with sequential chapter indices `1` and `2` on `ch1.md` and `ch2.md`, and leading YAML front matter stripped from every chapter file

### Requirement: Support grouped parts with optional heading-level nesting
The system SHALL allow `sections.mainmatter` entries to be either file paths or part objects (`{ part: "Part Title", chapters: [...] }`). When parts are present, the system SHALL emit a `<section class="part">` header (`<h1>`) and shift chapter heading levels down by one (`<h1>` to `<h2>`, up to `<h6>`) so PDF outlines and tables of contents nest chapters cleanly under their part.

#### Scenario: Book organized into parts and chapters
- **WHEN** `sections.mainmatter` defines a part titled `"Part I: Foundations"` containing `ch1.md` whose top heading is `# Introduction`
- **THEN** the assembled HTML renders `"Part I: Foundations"` as `<h1>` and `"Introduction"` as `<h2>` inside `<section class="chapter">`

### Requirement: Per-chapter relative asset resolution during assembly
The system SHALL resolve relative image paths and nested `:[alt](path)` includes inside each chapter file against that chapter file's own directory rather than the book root directory.

#### Scenario: Chapters in separate subdirectories with identically named figures
- **WHEN** `chapters/ch1/index.md` references `![A](fig1.png)` and `chapters/ch2/index.md` references `![B](fig1.png)`
- **THEN** the assembled output resolves them independently to `chapters/ch1/fig1.png` and `chapters/ch2/fig1.png` without collision
