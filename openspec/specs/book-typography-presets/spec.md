# book-typography-presets Specification

## Purpose

Ships built-in, publication-ready typography presets (`thesis`, `book`, `novel`, `none`) with print-safe break rules that layer cleanly underneath user stylesheets.

## Requirements

### Requirement: Built-in typography presets
The system SHALL provide selectable `layout.preset` values (`"thesis"`, `"book"`, `"novel"`, and `"none"`), loading the corresponding bundled preset stylesheet alongside `paged-base.css` when `layout.engine` is `"paged"` (and applying typography rules cleanly in `standard` mode when selected).

#### Scenario: Selecting the thesis preset
- **WHEN** `book.yaml` specifies `layout: { engine: paged, preset: thesis }`
- **THEN** the exported PDF applies academic thesis typography (serif body, generous line-height, wider inner binding margin, numbered figure/table/equation styling, and print break hygiene)

#### Scenario: User CSS overrides preset rules
- **WHEN** `book.yaml` specifies both `layout.preset: thesis` and `styles: ["university-overrides.css"]`
- **THEN** `university-overrides.css` is injected *after* the built-in preset stylesheet so university-specific fonts, margins, or heading styles cleanly override preset defaults
