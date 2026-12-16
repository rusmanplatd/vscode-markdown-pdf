# Proposal

## Why

Academic theses and technical books rely on structured scholarly elements that `vscode-markdown-pdf` currently lacks: footnotes, BibTeX/CSL citations and bibliographies, auto-numbered figures/tables/equations/sections, cross-references (`Figure 2.1`, `Equation (2.3)`, `Section 1.2`), and auto-generated Table of Contents / List of Figures / List of Tables. Today, authors must either maintain all numbers and references manually or abandon VS Code Markdown PDF for LaTeX/Pandoc. Adding a pure-TypeScript, two-pass academic Markdown engine inside `markdown-it` brings full scholarly authoring to both single-file and `book.yaml` projects with zero external CLI dependencies.

## What Changes

- Add standard Markdown footnote support (`[^1]` and `[^1]: ...`) with dual output modes: end-of-document/chapter `<section class="footnotes">` in standard mode, or inline `<span class="footnote">` elements in paged mode for bottom-of-page rendering.
- Introduce a two-pass `markdown-it` core pipeline that collects labels and computes sequential or chapter-scoped numbering (`chapter` mode like `2.1` vs. `flat` mode like `1`) before rendering:
  - Headings (`{#sec:id}`) and optional section numbering (`1.1`, `1.2.1`)
  - Figures (`![Caption](img.png){#fig:id}`) rendered as `<figure><img ...><figcaption>...</figcaption></figure>`
  - Tables (`: Caption {#tbl:id}` or `Table: Caption {#tbl:id}`) rendered with `<caption>`
  - Display equations (`$$ ... $$ {#eq:id}` and `\label{eq:id}`) rendered with right-aligned equation numbers `(2.1)`
- Resolve cross-references (`@fig:id`, `@tbl:id`, `@eq:id`, `@sec:id`) into `<a href="#...">` links with formatted labels, warning clearly on unresolved references.
- Generate semantic `<nav>` lists for `[[TOC]]`, `[[LOF]]`, and `[[LOT]]` (and `book.yaml` `toc`/`lof`/`lot` sections), structured for CSS `target-counter()` page numbers in Phase 4.
- Add lazy-loaded pure-JS BibTeX (`.bib`) and CSL-JSON citation/bibliography support (`[@key]`, `@key`, `[-@key]`) with built-in styles (`apa`, `ieee`, `chicago`, `vancouver`) and custom `.csl` files, rendering into `[[BIBLIOGRAPHY]]` or `book.yaml` `bibliography` sections.

## Capabilities

### New Capabilities

- `markdown-footnotes`: Parsing and rendering Markdown footnotes (`[^id]`) with standard endnotes and paged-mode footnote hooks.
- `academic-numbering-and-crossrefs`: Two-pass numbering and cross-referencing for sections, figures, tables, and equations using Pandoc/Quarto-compatible labels and LaTeX `\label{eq:...}`.
- `generated-document-lists`: Automatic generation of Table of Contents (`[[TOC]]`), List of Figures (`[[LOF]]`), and List of Tables (`[[LOT]]`) from the Pass-1 document index.
- `bibtex-csl-citations`: Pure-JS BibTeX/CSL-JSON citation resolution and formatted bibliography generation with built-in and custom CSL styles.

### Modified Capabilities

<!-- Works cleanly alongside existing sanitize: "gfm" because plugin-emitted tokens bypass raw HTML sanitization. -->

## Impact

- **New modules**: `src/academic-index.ts` (two-pass registry & numbering), `src/markdown-it-footnotes.ts`, `src/markdown-it-crossref.ts`, `src/markdown-it-lists.ts`, `src/citations.ts` (lazy-loaded `citation-js` wrapper).
- **Existing modules**: `src/extension.ts` (wire plugins and pass academic config), `src/book-assembler.ts` (run Pass 1 across all chapters before Pass 2, including in single-chapter draft mode), `src/markdown-it-named-headers.ts` (coordinate with Pass-1 heading IDs).
- **Dependencies**: Add `citation-js` (`@citation-js/core`, `@citation-js/plugin-bibtex`, `@citation-js/plugin-csl`) in `package.json`.
- **Settings**: Add `markdown-pdf.academic.*` configuration options (also configurable via `book.yaml` and front matter).
- **Tests**: Unit tests under `test/unit/` for every plugin, numbering mode, cross-reference edge case, and citation style.
