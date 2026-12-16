# Tasks

## 1. Markdown Footnotes

- [ ] 1.1 Create `src/markdown-it-footnotes.ts` supporting reference footnotes (`[^1]`, `[^1]: ...`), multi-line definitions, and inline footnotes (`^[...]`) with `footnoteMode: 'endnote' | 'paged'`; verify with unit tests covering both modes and `sanitize: "gfm"` compatibility.

## 2. Two-Pass Academic Index, Numbering & Cross-References

- [ ] 2.1 Create `src/academic-index.ts` implementing Pass-1 token indexing for deterministic heading IDs (reusing `githubSlugify` and honoring `{#sec:id}`), optional section numbering, figures (`{#fig:id}`), tables (`: Caption {#tbl:id}` / `Table: Caption {#tbl:id}`), and equations (`{#eq:id}` and `\label{eq:id}`) in both `chapter` and `flat` numbering modes; verify with unit tests.
- [ ] 2.2 Create `src/markdown-it-crossref.ts` implementing Pass-2 resolution for `@fig:`, `@tbl:`, `@eq:`, and `@sec:` (skipping code blocks/inline code and warning on unresolved labels) plus `<figure>`/`<figcaption>`, `<caption>`, and numbered `<div class="equation">` rendering; verify with unit tests including forward and cross-chapter references.

## 3. Generated Lists (TOC, LOF, LOT)

- [ ] 3.1 Create `src/markdown-it-lists.ts` to replace `[[TOC]]`, `[[LOF]]`, and `[[LOT]]` (and `book.yaml` `toc`/`lof`/`lot` placeholders) with semantic `<nav class="toc|lof|lot">` lists honoring `tocDepth` and resolved section/figure/table numbers; verify with unit tests.

## 4. BibTeX & CSL Citations

- [ ] 4.1 Add `@citation-js/core`, `@citation-js/plugin-bibtex`, and `@citation-js/plugin-csl` to `package.json` and create lazy-loaded `src/citations.ts` supporting `.bib` and CSL-JSON loading, built-in styles (`apa`, `ieee`, `chicago`, `vancouver`), custom `.csl` files, parenthetical/narrative/suppress-author syntax, and `[[BIBLIOGRAPHY]]` rendering; verify with unit tests covering styles, locators, email non-collision, and missing keys.

## 5. Pipeline Integration & Verification

- [ ] 5.1 Wire the academic plugins, `markdown-pdf.academic.*` settings in `package.json`, and full-book Pass-1 indexing into `src/extension.ts` and `src/book-assembler.ts` (including single-chapter draft mode); verify `npm run check`, `npm run build`, and `npm run test:unit` pass.
- [ ] 5.2 Verify an end-to-end thesis sample with footnotes, BibTeX citations, numbered figures/tables/equations, cross-references, and TOC/LOF/LOT exports cleanly via `npm run test:integration`.
