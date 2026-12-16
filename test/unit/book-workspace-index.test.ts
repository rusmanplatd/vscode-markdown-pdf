import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { BookWorkspaceIndex, countMarkdownWords, scanBibFile } from '../../src/book-workspace-index';

describe('book-workspace-index', () => {
  let tmpDir: string;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-pdf-ws-index-'));
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('counts prose words excluding front matter and code blocks', () => {
    const md = [
      '---',
      'title: Ignored',
      '---',
      '# Heading One',
      '',
      'Four words in prose.',
      '',
      '```ts',
      'const ignored = "many code words here";',
      '```',
    ].join('\n');
    assert.equal(countMarkdownWords(md), 6);
  });

  it('indexes book chapters, bib entries, and supports incremental per-file updates', () => {
    const chDir = path.join(tmpDir, 'chapters');
    fs.mkdirSync(chDir, { recursive: true });
    const ch1 = path.join(chDir, '01.md');
    const ch2 = path.join(chDir, '02.md');
    const bib = path.join(tmpDir, 'refs.bib');
    const manifest = path.join(tmpDir, 'book.yaml');

    fs.writeFileSync(ch1, '# Intro {#sec:intro}\n\nHello world.\n');
    fs.writeFileSync(ch2, '# Methods\n\n![Pipe](pipe.png){#fig:pipe}\n');
    fs.writeFileSync(bib, '@article{smith2020,\n  author = {Jane Smith},\n  year = {2020},\n  title = {Book Tools}\n}\n');
    fs.writeFileSync(
      manifest,
      [
        'academic:',
        '  bibliography: refs.bib',
        'sections:',
        '  mainmatter:',
        '    - chapters/01.md',
        '    - chapters/02.md',
      ].join('\n'),
    );

    const index = new BookWorkspaceIndex();
    index.loadFromManifest(manifest);

    assert.equal(index.findLabel('fig:pipe')?.refText, 'Figure 2.1');
    assert.equal(index.findBibEntry('smith2020')?.year, '2020');
    assert.equal(index.getTotalWordCount(), 4);

    // Incremental update on ch2 only
    index.updateFile(ch2, '# Methods\n\n![Pipe](pipe.png){#fig:pipe}\n\n![New](new.png){#fig:new}\n');
    assert.equal(index.findLabel('fig:new')?.refText, 'Figure 2.2');
    assert.equal(index.findLabel('sec:intro')?.filePath, ch1);
  });

  it('scans BibTeX entry line numbers accurately', () => {
    const entries = scanBibFile('\n@book{doe2021,\n  author={John Doe},\n  year={2021},\n  title={Writing}\n}\n', '/tmp/refs.bib');
    assert.equal(entries.length, 1);
    assert.equal(entries[0].key, 'doe2021');
    assert.equal(entries[0].line, 1);
  });
});
