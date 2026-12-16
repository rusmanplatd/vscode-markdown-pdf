declare module 'markdown-it-container' {
  import type { MarkdownIt, Token } from 'markdown-it';

  interface ContainerOptions {
    validate?: (name: string) => boolean | number;
    render?: (tokens: Token[], idx: number) => string;
  }

  const markdownItContainer: (md: MarkdownIt, name: string, options: ContainerOptions) => void;
  export default markdownItContainer;
}
