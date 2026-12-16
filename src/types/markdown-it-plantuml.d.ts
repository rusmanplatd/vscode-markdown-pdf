declare module 'markdown-it-plantuml' {
  import type { MarkdownIt } from 'markdown-it';

  interface PlantumlOptions {
    openMarker?: string;
    closeMarker?: string;
    server?: string;
  }

  const markdownItPlantuml: (md: MarkdownIt, options?: PlantumlOptions) => void;
  export default markdownItPlantuml;
}
