# academic-numbering-and-crossrefs Specification

## Purpose

Provides deterministic numbering and cross-referencing across single documents and multi-chapter books for sections, figures, tables, and display equations using Pandoc/Quarto-compatible syntax and LaTeX `\label{eq:...}`.

## Requirements

### Requirement: Auto-numbering of sections, figures, tables, and equations
The system SHALL support configurable numbering modes (`chapter` e.g. `2.1`, `flat` e.g. `1`, or `none`) for figures (`![Caption](img.png){#fig:id}`), tables (`: Caption {#tbl:id}` or `Table: Caption {#tbl:id}`), display equations (`$$ ... $$ {#eq:id}` and `\label{eq:id}`), and headings (`{#sec:id}` with optional `sectionNumbers: true`).

#### Scenario: Chapter-scoped figure and equation numbering
- **WHEN** `numbering` is `"chapter"` and Chapter 2 contains two labeled figures (`{#fig:a}`, `{#fig:b}`) and one labeled display equation (`\label{eq:loss}`)
- **THEN** the figures are numbered `Figure 2.1` and `Figure 2.2` inside `<figure id="fig:a">` / `<figure id="fig:b">` with `<figcaption>`, and the equation renders with `(2.1)` inside `<div id="eq:loss" class="equation">`

#### Scenario: Flat numbering in a single-file document
- **WHEN** `numbering` is `"flat"` in a standalone Markdown file with two labeled tables
- **THEN** the tables are numbered `Table 1` and `Table 2`

### Requirement: Cross-reference resolution across forward and cross-chapter links
The system SHALL resolve `@fig:id`, `@tbl:id`, `@eq:id`, and `@sec:id` references (outside code blocks and inline code) into `<a href="#...">` links displaying the formatted target label (e.g., `Figure 2.1`, `Table 1.2`, `Equation (2.1)`, `Section 3.2`), including forward references and references across chapters in a `book.yaml` project.

#### Scenario: Forward reference to a later chapter's figure
- **WHEN** Chapter 1 contains `As shown in @fig:results` and Chapter 3 defines `![Accuracy](acc.png){#fig:results}` as its first figure
- **THEN** Chapter 1 renders `<a href="#fig:results" class="crossref">Figure 3.1</a>`

#### Scenario: Unresolved cross-reference warning
- **WHEN** a document references `@fig:nonexistent` and no matching label exists
- **THEN** export succeeds without crashing, renders a visible unresolved marker (e.g. `??fig:nonexistent`), and logs a warning naming the missing reference
