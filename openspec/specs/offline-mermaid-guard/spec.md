# offline-mermaid-guard Specification

## Purpose

Prevents unnecessary remote Mermaid CDN loading and runtime initialization errors when exporting documents that contain no Mermaid diagrams or when exporting without network access.

## Requirements

### Requirement: Conditional Mermaid script loading
The system SHALL inject the configured Mermaid script and initialization block only when the rendered HTML contains at least one Mermaid diagram container (`class="mermaid"`).

#### Scenario: Document contains no Mermaid blocks
- **WHEN** a Markdown document with no `mermaid` fenced code blocks is exported to HTML or PDF
- **THEN** the generated HTML does not include the external Mermaid `<script src="...">` tag or `mermaid.initialize(...)` call

#### Scenario: Document contains a Mermaid block
- **WHEN** a Markdown document contains a `mermaid` fenced code block
- **THEN** the generated HTML includes the configured Mermaid script and initialization block

### Requirement: Guarded Mermaid initialization when offline
The system SHALL guard the Mermaid initialization call so that if the Mermaid script fails to load (for example, in an offline environment), the page does not throw an uncaught `ReferenceError` during headless PDF rendering.

#### Scenario: Mermaid script unavailable offline
- **WHEN** a document with a Mermaid block is rendered while the configured `mermaidServer` is unreachable
- **THEN** page initialization checks for `typeof mermaid !== 'undefined'` before calling `mermaid.initialize(...)` and completes export without an uncaught script exception
