declare module 'markdown-it-emoji' {
  import type { MarkdownIt } from 'markdown-it';

  interface EmojiOptions {
    defs?: Record<string, string>;
  }

  const full: (md: MarkdownIt, options?: EmojiOptions) => void;
  export { full };
}
