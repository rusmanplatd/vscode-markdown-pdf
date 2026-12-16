import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import markdownIt from 'markdown-it';
import { CitationManager, markdownItCitations } from '../../src/citations';

describe('citations', () => {
  let tmpDir: string;
  let bibPath: string;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-pdf-cite-'));
    bibPath = path.join(tmpDir, 'refs.bib');
    fs.writeFileSync(
      bibPath,
      [
        '@article{smith2020,',
        '  author = {Jane Smith},',
        '  title = {Long-Form Markdown},',
        '  journal = {Journal of Tools},',
        '  year = {2020}',
        '}',
        '@book{doe2021,',
        '  author = {John Doe},',
        '  title = {Academic Publishing},',
        '  publisher = {Press},',
        '  year = {2021}',
        '}',
      ].join('\n'),
    );
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('formats parenthetical, narrative, suppress-author, locators, and bibliography in APA style', () => {
    const manager = CitationManager.create({ bibFiles: ['refs.bib'], style: 'apa', baseDir: tmpDir });
    const md = markdownIt();
    md.use(markdownItCitations, { manager });

    const html = md.render([
      '@smith2020 argues this point [@doe2021, pp. 10-12] and [-@smith2020].',
      '',
      'Contact user@example.com or `@smith2020`.',
      '',
      '[[BIBLIOGRAPHY]]',
    ].join('\n'));

    assert.match(html, /Smith \(2020\)<\/span> argues this point/);
    assert.match(html, /\(Doe, 2021, pp\. 10–12\)/);
    assert.match(html, /\(2020\)/);
    assert.match(html, /user@example\.com/);
    assert.match(html, /<code>@smith2020<\/code>/);
    assert.match(html, /<section class="bibliography">/);
    assert.match(html, /Long-Form Markdown/);
  });

  it('supports IEEE numeric style and warns on missing citation keys without crashing', () => {
    const missing: string[] = [];
    const manager = CitationManager.create({
      bibFiles: ['refs.bib'],
      style: 'ieee',
      baseDir: tmpDir,
      onMissingKey: (k) => missing.push(k),
    });
    const md = markdownIt();
    md.use(markdownItCitations, { manager });

    const html = md.render('See [@smith2020] and [@unknown2025].');
    assert.match(html, /\[1\]/);
    assert.match(html, /<span class="citation-missing">\[\?unknown2025\]<\/span>/);
    assert.deepEqual(missing, ['unknown2025']);
    assert.match(html, /<section class="bibliography">/);
  });
});
