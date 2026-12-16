import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import markdownIt from 'markdown-it';
import { markdownItCrossref } from '../../src/markdown-it-crossref';
import { markdownItLists } from '../../src/markdown-it-lists';

describe('markdownItLists', () => {
  it('generates TOC, LOF, and LOT honoring tocDepth and sectionNumbers', () => {
    const md = markdownIt();
    const config = { numbering: 'chapter' as const, sectionNumbers: true, tocDepth: 2 };
    md.use(markdownItCrossref, { config, chapterIndex: 1 });
    md.use(markdownItLists);

    const html = md.render([
      '[[TOC]]',
      '',
      '[[LOF]]',
      '',
      '[[LOT]]',
      '',
      '# Intro',
      '',
      '## Scope',
      '',
      '### Deep Details',
      '',
      '![Diagram](a.png){#fig:diag}',
      '',
      ': Results {#tbl:res}',
      '',
      '| K | V |',
      '|---|---|',
      '| 1 | 2 |',
    ].join('\n'));

    assert.match(html, /<nav class="toc">[\s\S]*<a href="#intro">1 Intro<\/a>[\s\S]*<a href="#scope">1\.1 Scope<\/a>/);
    assert.doesNotMatch(html, /Deep Details<\/a>/);
    assert.match(html, /<nav class="lof">[\s\S]*<a href="#fig:diag">Figure 1\.1: Diagram<\/a>/);
    assert.match(html, /<nav class="lot">[\s\S]*<a href="#tbl:res">Table 1\.1: Results<\/a>/);
  });
});
