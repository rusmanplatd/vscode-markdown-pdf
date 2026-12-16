# Design

## Context

See `proposal.md` for motivation and scope. Phase 2 (`book-project-assembly`) wraps chapters in semantic `<section>` elements with `data-chapter-index`. Currently `src/markdown-it-named-headers.ts` assigns heading IDs lazily inside `renderer.rules.heading_open`, which prevents forward references and top-of-document `[[TOC]]` generation. Phase 3 introduces a pure-TypeScript two-pass `markdown-it` core pipeline and a lazy-loaded `citation-js` adapter.

## Goals / Non-Goals

**Goals:**
- Resolve forward references, `[[TOC]]`/`[[LOF]]`/`[[LOT]]`, and cross-chapter numbering cleanly in both full-book and single-chapter draft exports.
- Keep all academic plugins 100% pure TypeScript (no `vscode` imports) and safe under `sanitize: "gfm"`.
- Avoid slowing down extension activation or non-academic exports by lazy-loading `citation-js` only when `bibliography` is configured.
- Support both Pandoc/Quarto (`{#eq:id}`) and LaTeX (`\label{eq:id}`) equation labels seamlessly with existing KaTeX rendering.

**Non-Goals:**
- Computing physical page numbers for TOC/LOF/LOT (handled by CSS `target-counter()` in Phase 4 Paged.js).
- VS Code editor autocomplete, hover previews, or squiggly diagnostics for `@ref`/`@cite` (Phase 5).
- Supporting non-CSL citation engines (e.g., BibLaTeX `.bst` files).

## Decisions

### 1. Two-pass `AcademicIndex` shared across single-file and multi-chapter books (`src/academic-index.ts`)
- **Choice**: Separate indexing from rendering:
  - **Pass 1 (Index)**: Parse each document/chapter into `markdown-it` tokens, assign deterministic heading IDs (honoring explicit `{#sec:id}` and deduplicating slugs), and populate an `AcademicIndex` (`headings[]`, `figures[]`, `tables[]`, `equations[]`, `labels: Map<id, Entry>`, `citedKeys: Set<string>`).
  - **Pass 2 (Resolve & Render)**: Rewrite `@fig:`/`@tbl:`/`@eq:`/`@sec:` tokens, inject `[[TOC]]`/`[[LOF]]`/`[[LOT]]`/`[[BIBLIOGRAPHY]]` HTML tokens, and render.
- **Rationale**: Works identically for standalone files and `book.yaml` projects, and enables Phase 2's fast single-chapter draft mode to run Pass 1 over all chapters (~20–50ms) and Pass 2 + Puppeteer only on the active chapter.
- **Alternative considered**: Post-processing rendered HTML strings with regex/cheerio. Rejected because token-level passes respect code blocks, inline code, and math spans natively without HTML re-parsing fragility.

### 2. Equation label extraction before KaTeX rendering
- **Choice**: Support both trailing `{#eq:id}` after `$$` / `\[...\]` / ` ```math ` blocks and `\label{eq:id}` inside the math content. Strip `\label{...}` before passing the expression to `renderMath()` (KaTeX) so KaTeX does not choke on `\label` in strict mode, and wrap the rendered KaTeX output in `<div id="eq:id" class="equation"><span class="eq-body">...</span><span class="eq-number">(2.1)</span></div>`.
- **Rationale**: Covers both Pandoc/Quarto users and Overleaf/LaTeX migrants with minimal parser complexity.

### 3. Citation engine (`src/citations.ts`) via lazy-loaded `citation-js`
- **Choice**: Use `@citation-js/core`, `@citation-js/plugin-bibtex`, and `@citation-js/plugin-csl` loaded on demand when `bibliography` is non-empty. Disambiguate `@key` citations from cross-references by reserving prefixes `fig:`, `tbl:`, `eq:`, `sec:` for cross-refs and requiring word-boundary / non-email context (not preceded by `[A-Za-z0-9._%+-]`).
- **Rationale**: Pure JS, offline-capable, supports `.bib`, `.json`, and arbitrary university `.csl` files without requiring Pandoc. Lazy loading keeps non-academic startup cost at zero.
- **Alternative considered**: Shelling out to `pandoc --citeproc`. Rejected because requiring users to install Pandoc breaks the extension's self-contained philosophy.

### 4. Dual-mode footnote rendering (`src/markdown-it-footnotes.ts`)
- **Choice**: Emit `<section class="footnotes">` in `standard` layout mode, and inline `<span class="footnote">...</span>` in `paged` layout mode (controlled by a single `footnoteMode: 'endnote' | 'paged'` option).
- **Rationale**: Gives clean, readable footnotes today in standard Chromium `page.pdf()` while requiring zero Markdown changes when users enable Phase 4's Paged.js bottom-of-page footnotes.

## Risks / Trade-offs

- **Bundle size growth from `citation-js`** -> Adding `citation-js` + CSL processor increases `dist/extension.js` by ~1–2 MB. Mitigation: bundle as a separate lazy chunk or lazy `require()` so activation stays fast and memory is only allocated when a bibliography is used.
- **Interaction with `markdown-it-named-headers.ts`** -> Existing heading slug logic must stay GitHub-compatible for documents without academic features. Mitigation: reuse `githubSlugify` from `src/markdown-it-named-headers.ts` inside Pass 1 so slug behavior is 100% consistent.
- **Disambiguating `@cite` vs. prose `@handles` / emails** -> Bare `@word` could match social handles. Mitigation: only resolve bare `@key` when `key` exists in the loaded bibliography (or explicitly inside `[...@key...]`), leaving unknown bare `@handles` untouched as literal text.
