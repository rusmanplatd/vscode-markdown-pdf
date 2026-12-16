# authoring-diagnostics Specification

## Purpose

Reports real-time editor warnings for broken cross-references, missing citation keys, duplicate labels across chapters, and missing relative image or include files before export.

## Requirements

### Requirement: Real-time reference, citation, and asset diagnostics
The system SHALL report VS Code diagnostics (configurable via `markdown-pdf.authoring.diagnostics`, default `true`) on open Markdown documents for:
- Unresolved cross-references (`@fig:`, `@tbl:`, `@eq:`, `@sec:`)
- Unknown citation keys inside `[...@key...]`
- Duplicate `{#fig:...}`, `{#tbl:...}`, `{#eq:...}`, or `{#sec:...}` labels defined in multiple locations
- Missing local relative image paths (`![](missing.png)`) and missing `:[alt](missing.md)` include paths

#### Scenario: Broken figure reference and missing image flagged while editing
- **WHEN** a chapter contains `See @fig:typo` and `![Chart](img/does-not-exist.png)` outside code blocks
- **THEN** the Problems panel and editor gutter display warnings on both ranges identifying the unresolved label and missing file path

#### Scenario: Code blocks and inline code produce no diagnostics
- **WHEN** a chapter includes `` `@fig:example` `` or a fenced code block containing `![demo](missing.png)`
- **THEN** no diagnostics are reported for those code spans or blocks
