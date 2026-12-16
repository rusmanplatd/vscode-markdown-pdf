import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { BookWorkspaceIndex } from '../../src/book-workspace-index';
import { buildBookTreeNodes } from '../../src/book-tree-view';

describe('book-tree-view', () => {
  let tmpDir: string;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-pdf-tree-'));
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('builds Front Matter, Parts/Chapters, Back Matter, and total word count summary', () => {
    fs.mkdirSync(path.join(tmpDir, 'front'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'ch'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'front', 'abstract.md'), 'One two three.');
    fs.writeFileSync(path.join(tmpDir, 'ch', '01.md'), 'Alpha beta.');
    fs.writeFileSync(path.join(tmpDir, 'ch', '02.md'), 'Gamma.');
    const manifest = path.join(tmpDir, 'book.yaml');
    fs.writeFileSync(
      manifest,
      [
        'title: "My Book"',
        'sections:',
        '  frontmatter:',
        '    - front/abstract.md',
        '    - toc',
        '  mainmatter:',
        '    - part: "Part I"',
        '      chapters:',
        '        - ch/01.md',
        '        - ch/02.md',
        '  backmatter:',
        '    - bibliography',
      ].join('\n'),
    );

    const index = new BookWorkspaceIndex();
    index.loadFromManifest(manifest);
    const tree = buildBookTreeNodes(index);

    assert.equal(tree[0].label, 'Front Matter');
    assert.equal(tree[0].children?.[0].description, '3w');
    assert.equal(tree[0].children?.[1].label, 'TOC');
    assert.equal(tree[1].label, 'Main Matter');
    assert.equal(tree[1].children?.[0].label, 'Part I');
    assert.equal(tree[1].children?.[0].children?.[0].label, '1. 01.md');
    assert.equal(tree[1].children?.[0].children?.[1].label, '2. 02.md');
    assert.equal(tree[2].label, 'Back Matter');
    assert.equal(tree[3].label, 'My Book');
    assert.equal(tree[3].description, 'Total: 6w');
  });
});
