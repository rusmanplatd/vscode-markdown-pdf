import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { BookWorkspaceIndex } from '../../src/book-workspace-index';
import { queryCompletions, queryDefinition, queryHover } from '../../src/book-language-providers';

describe('book-language-providers', () => {
  let tmpDir: string;
  let index: BookWorkspaceIndex;
  let ch1Path: string;
  let bibPath: string;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-pdf-lang-'));
    ch1Path = path.join(tmpDir, '01.md');
    bibPath = path.join(tmpDir, 'refs.bib');
    const manifest = path.join(tmpDir, 'book.yaml');

    fs.writeFileSync(ch1Path, '# Intro {#sec:intro}\n\n![Pipeline](pipe.png){#fig:pipe}\n');
    fs.writeFileSync(bibPath, '@article{smith2020,\n  author={Jane Smith},\n  year={2020},\n  title={Book Tools}\n}\n');
    fs.writeFileSync(
      manifest,
      'academic:\n  bibliography: refs.bib\nsections:\n  mainmatter:\n    - 01.md\n',
    );

    index = new BookWorkspaceIndex();
    index.loadFromManifest(manifest);
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('suggests figure refs and BibTeX keys outside code regions', () => {
    const refText = 'See @fig:';
    const refs = queryCompletions(index, refText, refText.length);
    assert.equal(refs.length, 1);
    assert.equal(refs[0].label, 'fig:pipe');
    assert.match(refs[0].detail, /Figure 1\.1: Pipeline/);

    const citeText = 'Prior [@smi';
    const cites = queryCompletions(index, citeText, citeText.length);
    assert.equal(cites.length, 1);
    assert.equal(cites[0].label, 'smith2020');

    const codeText = '```\nSee @fig:\n```';
    assert.deepEqual(queryCompletions(index, codeText, 13), []);
  });

  it('provides hover previews and go-to-definition targets', () => {
    const doc = 'See @fig:pipe and [@smith2020].';
    const figOffset = doc.indexOf('fig:pipe') + 2;
    const citeOffset = doc.indexOf('smith2020') + 2;

    assert.match(queryHover(index, doc, figOffset) || '', /\*\*Figure 1\.1\*\*: Pipeline/);
    assert.match(queryHover(index, doc, citeOffset) || '', /\*\*@smith2020\*\* — Jane Smith \(2020\)/);

    assert.deepEqual(queryDefinition(index, doc, figOffset), {
      filePath: ch1Path,
      line: 2,
      character: 0,
    });
    assert.deepEqual(queryDefinition(index, doc, citeOffset), {
      filePath: bibPath,
      line: 0,
      character: 0,
    });
  });
});
