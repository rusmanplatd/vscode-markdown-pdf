import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import markdownIt from 'markdown-it';
import markdownItKatex from '@vscode/markdown-it-katex';
import { AcademicIndex, indexMarkdownSource } from '../../src/academic-index';

describe('academic-index', () => {
  function createMd(): markdownIt.MarkdownIt {
    const md = markdownIt();
    md.use(markdownItKatex, { enableBareBlocks: true, enableMathBlockInHtml: false });
    return md;
  }

  it('indexes headings, figures, tables, and equations in chapter numbering mode', () => {
    const md = createMd();
    const index = new AcademicIndex({ numbering: 'chapter', sectionNumbers: true, tocDepth: 3 });

    indexMarkdownSource(
      md,
      [
        '# Introduction {#sec:intro}',
        '',
        '## Background',
        '',
        '![Arch](arch.png){#fig:arch}',
        '',
        ': Benchmark {#tbl:bench}',
        '',
        '| A | B |',
        '|---|---|',
        '| 1 | 2 |',
        '',
        '$$',
        'E = mc^2 \\label{eq:einstein}',
        '$$',
      ].join('\n'),
      index,
      2,
    );

    assert.equal(index.headings[0].id, 'sec:intro');
    assert.equal(index.headings[0].numberStr, '2');
    assert.equal(index.headings[1].id, 'background');
    assert.equal(index.headings[1].numberStr, '2.1');
    assert.equal(index.labels.get('fig:arch')?.refText, 'Figure 2.1');
    assert.equal(index.labels.get('tbl:bench')?.refText, 'Table 2.1');
    assert.equal(index.labels.get('eq:einstein')?.refText, 'Equation (2.1)');
  });

  it('supports flat numbering mode and trailing $$ {#eq:id} labels', () => {
    const md = createMd();
    const index = new AcademicIndex({ numbering: 'flat', sectionNumbers: false, tocDepth: 3 });

    indexMarkdownSource(
      md,
      [
        ': First {#tbl:t1}',
        '',
        'Table: Second {#tbl:t2}',
        '',
        '$$',
        'a^2 + b^2 = c^2',
        '$$ {#eq:pyth}',
      ].join('\n'),
      index,
      1,
    );

    assert.equal(index.labels.get('tbl:t1')?.refText, 'Table 1');
    assert.equal(index.labels.get('tbl:t2')?.refText, 'Table 2');
    assert.equal(index.labels.get('eq:pyth')?.refText, 'Equation (1)');
  });
});
