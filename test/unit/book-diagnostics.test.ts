import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { BookWorkspaceIndex } from '../../src/book-workspace-index';
import { scanDocumentDiagnostics } from '../../src/book-diagnostics';

describe('book-diagnostics', () => {
  let tmpDir: string;
  let ch1Path: string;
  let ch2Path: string;
  let index: BookWorkspaceIndex;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-pdf-diag-'));
    ch1Path = path.join(tmpDir, '01.md');
    ch2Path = path.join(tmpDir, '02.md');
    const bibPath = path.join(tmpDir, 'refs.bib');
    const manifest = path.join(tmpDir, 'book.yaml');

    fs.writeFileSync(path.join(tmpDir, 'ok.png'), '');
    fs.writeFileSync(ch1Path, '![A](ok.png){#fig:dup}\n');
    fs.writeFileSync(ch2Path, '![B](ok.png){#fig:dup}\n');
    fs.writeFileSync(bibPath, '@article{smith2020,\n  author={Jane Smith},\n  year={2020}\n}\n');
    fs.writeFileSync(
      manifest,
      'academic:\n  bibliography: refs.bib\nsections:\n  mainmatter:\n    - 01.md\n    - 02.md\n',
    );

    index = new BookWorkspaceIndex();
    index.loadFromManifest(manifest);
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('flags unresolved crossrefs, missing citations, duplicate labels, and missing assets while ignoring code', () => {
    const doc = [
      'See @fig:missing and [@typo2021] and [@smith2020].',
      '![B](ok.png){#fig:dup}',
      '![Bad](missing.png)',
      ':[Part](missing.md)',
      '`@fig:ignored`',
      '```md',
      '![Demo](missing-in-code.png)',
      '```',
    ].join('\n');

    const diags = scanDocumentDiagnostics(doc, ch2Path, index);
    const codes = diags.map((d) => d.code);

    assert.ok(codes.includes('unresolved-crossref'));
    assert.ok(codes.includes('missing-citation'));
    assert.ok(codes.includes('duplicate-label'));
    assert.equal(codes.filter((c) => c === 'missing-asset').length, 2);
    assert.ok(!diags.some((d) => d.message.includes('fig:ignored')));
    assert.ok(!diags.some((d) => d.message.includes('missing-in-code.png')));
  });
});
