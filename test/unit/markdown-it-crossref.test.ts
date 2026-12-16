import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import markdownIt from 'markdown-it';
import markdownItKatex from '@vscode/markdown-it-katex';
import { AcademicIndex, indexMarkdownSource } from '../../src/academic-index';
import { markdownItCrossref } from '../../src/markdown-it-crossref';

describe('markdownItCrossref', () => {
  it('resolves figures, tables, equations, forward refs, and unresolved warnings', () => {
    const md = markdownIt();
    md.use(markdownItKatex, { enableBareBlocks: true, enableMathBlockInHtml: false });
    const warnings: string[] = [];
    md.use(markdownItCrossref, {
      config: { numbering: 'chapter', sectionNumbers: true, tocDepth: 3 },
      chapterIndex: 2,
      onUnresolvedRef: (id) => warnings.push(id),
    });

    const html = md.render([
      '# Methods {#sec:methods}',
      '',
      'See @fig:arch, @tbl:bench, @eq:einstein, and @fig:missing. Also `@fig:code`.',
      '',
      '![System architecture](arch.png){#fig:arch}',
      '',
      ': Benchmark results {#tbl:bench}',
      '',
      '| A | B |',
      '|---|---|',
      '| 1 | 2 |',
      '',
      '$$',
      'E = mc^2 \\label{eq:einstein}',
      '$$',
    ].join('\n'));

    assert.match(html, /<h1 id="sec:methods"><span class="section-number">2 <\/span>Methods<\/h1>/);
    assert.match(html, /<a href="#fig:arch" class="crossref">Figure 2\.1<\/a>/);
    assert.match(html, /<a href="#tbl:bench" class="crossref">Table 2\.1<\/a>/);
    assert.match(html, /<a href="#eq:einstein" class="crossref">Equation \(2\.1\)<\/a>/);
    assert.match(html, /<span class="crossref-unresolved">\?\?fig:missing<\/span>/);
    assert.match(html, /<code>@fig:code<\/code>/);
    assert.match(html, /<figure id="fig:arch"><img src="arch\.png" alt="System architecture"><figcaption>Figure 2\.1: System architecture<\/figcaption><\/figure>/);
    assert.match(html, /<table id="tbl:bench">\n<caption>Table 2\.1: Benchmark results<\/caption>/);
    assert.match(html, /<div id="eq:einstein" class="equation">[\s\S]*<span class="eq-number">\(2\.1\)<\/span><\/div>/);
    assert.deepEqual(warnings, ['fig:missing']);
  });

  it('resolves cross-chapter references using a shared Pass-1 AcademicIndex', () => {
    const index = new AcademicIndex({ numbering: 'chapter', sectionNumbers: true, tocDepth: 3 });
    const pass1Md = markdownIt();
    indexMarkdownSource(pass1Md, '# Intro\n', index, 1);
    indexMarkdownSource(pass1Md, '# Results\n\n![Accuracy](acc.png){#fig:results}\n', index, 3);

    const ch1Md = markdownIt();
    ch1Md.use(markdownItCrossref, { index, chapterIndex: 1 });
    const ch1Html = ch1Md.render('# Intro\n\nAs shown in @fig:results.\n');

    assert.match(ch1Html, /<a href="#fig:results" class="crossref">Figure 3\.1<\/a>/);
  });
});
