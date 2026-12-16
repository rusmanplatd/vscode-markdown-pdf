import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import markdownIt from 'markdown-it';
import { loadBookManifest } from '../../src/book-manifest';
import { assembleBook, shiftHeadingLevels } from '../../src/book-assembler';

describe('book-assembler', () => {
  let tmpRoot: string;

  before(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-pdf-book-asm-'));
  });

  after(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('shifts heading levels cleanly and clamps at h6', () => {
    const out = shiftHeadingLevels('<h1>Ch</h1>\n<h2>Sec</h2>\n<h6>Deep</h6>', 1);
    assert.equal(out, '<h2>Ch</h2>\n<h3>Sec</h3>\n<h6>Deep</h6>');
  });

  it('assembles frontmatter, parts/chapters with shifted headings, and backmatter', () => {
    const dir = path.join(tmpRoot, 'parts-book');
    fs.mkdirSync(path.join(dir, 'front'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'ch1'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'ch2'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'back'), { recursive: true });

    fs.writeFileSync(path.join(dir, 'front', 'cover.md'), '# Cover Page\n');
    fs.writeFileSync(path.join(dir, 'ch1', 'index.md'), '---\ntitle: Ch1\n---\n# Intro\n\n## Background\n');
    fs.writeFileSync(path.join(dir, 'ch2', 'index.md'), '# Methods\n');
    fs.writeFileSync(path.join(dir, 'back', 'appendix.md'), '# Appendix A\n');

    const manifestPath = path.join(dir, 'book.yaml');
    fs.writeFileSync(
      manifestPath,
      [
        'sections:',
        '  frontmatter:',
        '    - front/cover.md',
        '    - toc',
        '  mainmatter:',
        '    - part: "Part I: Foundations"',
        '      chapters:',
        '        - ch1/index.md',
        '        - ch2/index.md',
        '  backmatter:',
        '    - bibliography',
        '    - back/appendix.md',
      ].join('\n'),
    );

    const md = markdownIt();
    const manifest = loadBookManifest(manifestPath);
    const result = assembleBook({
      manifest,
      renderMarkdown: (body) => md.render(body).trim(),
    });

    assert.equal(result.chapterFound, true);
    assert.match(result.html, /<section class="frontmatter" data-source="front\/cover\.md">/);
    assert.match(result.html, /<section class="frontmatter generated-toc">\[\[TOC\]\]<\/section>/);
    assert.match(result.html, /<section class="part" data-part-title="Part I: Foundations">\n<h1 class="part-title">Part I: Foundations<\/h1>/);
    assert.match(result.html, /<section class="chapter" data-source="ch1\/index\.md" data-chapter-index="1" data-part-title="Part I: Foundations">\n<h2>Intro<\/h2>\n<h3>Background<\/h3>/);
    assert.match(result.html, /<section class="chapter" data-source="ch2\/index\.md" data-chapter-index="2" data-part-title="Part I: Foundations">\n<h2>Methods<\/h2>/);
    assert.match(result.html, /<section class="backmatter generated-bibliography">\[\[BIBLIOGRAPHY\]\]<\/section>/);
    assert.match(result.html, /<section class="backmatter" data-source="back\/appendix\.md">/);
    assert.doesNotMatch(result.html, /title: Ch1/);
  });

  it('supports single-chapter draft mode preserving chapterIndex and part context', () => {
    const dir = path.join(tmpRoot, 'draft-book');
    fs.mkdirSync(path.join(dir, 'chapters'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'chapters', '01.md'), '# One\n');
    fs.writeFileSync(path.join(dir, 'chapters', '02.md'), '---\nmargin:\n  left: "2cm"\n---\n# Two\n');

    const manifestPath = path.join(dir, 'book.yaml');
    fs.writeFileSync(
      manifestPath,
      [
        'sections:',
        '  mainmatter:',
        '    - chapters/01.md',
        '    - chapters/02.md',
      ].join('\n'),
    );

    const md = markdownIt();
    const manifest = loadBookManifest(manifestPath);
    const draft = assembleBook({
      manifest,
      chapterPath: path.join(dir, 'chapters', '02.md'),
      renderMarkdown: (body) => md.render(body).trim(),
    });

    assert.equal(draft.chapterFound, true);
    assert.equal(draft.sections.length, 1);
    assert.equal(draft.sections[0].chapterIndex, 2);
    assert.deepEqual(draft.activeChapterFrontMatter, { margin: { left: '2cm' } });
    assert.match(draft.html, /data-chapter-index="2"/);
    assert.doesNotMatch(draft.html, /<h1>One<\/h1>/);
  });

  it('reports chapterFound=false when draft file is not in book.yaml', () => {
    const dir = path.join(tmpRoot, 'unlisted-book');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'ch1.md'), '# One\n');
    fs.writeFileSync(path.join(dir, 'notes.md'), '# Notes\n');
    const manifestPath = path.join(dir, 'book.yaml');
    fs.writeFileSync(manifestPath, 'sections:\n  mainmatter:\n    - ch1.md\n');

    const manifest = loadBookManifest(manifestPath);
    const draft = assembleBook({
      manifest,
      chapterPath: path.join(dir, 'notes.md'),
      renderMarkdown: (body) => body,
    });

    assert.equal(draft.chapterFound, false);
    assert.equal(draft.sections.length, 0);
  });
});
