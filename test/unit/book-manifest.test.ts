import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { discoverBookManifest, loadBookManifest, resolveBookExportTarget } from '../../src/book-manifest';

describe('book-manifest', () => {
  let tmpRoot: string;

  before(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-pdf-book-manifest-'));
  });

  after(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('discovers book.yaml upward from a nested chapter and stops at workspace root', () => {
    const outerDir = path.join(tmpRoot, 'outer');
    const wsDir = path.join(outerDir, 'workspace');
    const chapterDir = path.join(wsDir, 'chapters', 'part1');
    fs.mkdirSync(chapterDir, { recursive: true });
    fs.writeFileSync(path.join(outerDir, 'book.yaml'), 'sections: {}');
    fs.writeFileSync(path.join(wsDir, 'book.yaml'), 'sections: {}');
    const chapterFile = path.join(chapterDir, 'ch1.md');
    fs.writeFileSync(chapterFile, '# Ch1');

    assert.equal(discoverBookManifest(chapterFile, wsDir), path.join(wsDir, 'book.yaml'));

    // Without a manifest inside wsDir2, discovery must stop at wsDir2 and not leak into outerDir.
    const wsDir2 = path.join(outerDir, 'workspace2');
    const ch2 = path.join(wsDir2, 'ch2.md');
    fs.mkdirSync(wsDir2, { recursive: true });
    fs.writeFileSync(ch2, '# Ch2');
    assert.equal(discoverBookManifest(ch2, wsDir2), null);
  });

  it('prefers markdown-pdf.book.yaml over book.yaml in the same directory', () => {
    const dir = path.join(tmpRoot, 'precedence');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'book.yaml'), 'sections: {}');
    fs.writeFileSync(path.join(dir, 'markdown-pdf.book.yaml'), 'sections: {}');
    const file = path.join(dir, 'intro.md');
    fs.writeFileSync(file, '# Intro');

    assert.equal(discoverBookManifest(file, dir), path.join(dir, 'markdown-pdf.book.yaml'));
  });

  it('loads and validates manifest sections, parts, output, and styles relative to bookRoot', () => {
    const bookDir = path.join(tmpRoot, 'valid-book');
    fs.mkdirSync(path.join(bookDir, 'front'), { recursive: true });
    fs.mkdirSync(path.join(bookDir, 'chapters'), { recursive: true });
    fs.writeFileSync(path.join(bookDir, 'front', 'cover.md'), '# Cover');
    fs.writeFileSync(path.join(bookDir, 'chapters', '01.md'), '# Ch 1');
    fs.writeFileSync(path.join(bookDir, 'chapters', '02.md'), '# Ch 2');

    const manifestPath = path.join(bookDir, 'book.yaml');
    fs.writeFileSync(
      manifestPath,
      [
        'title: "My Thesis"',
        'author: "Jane Doe"',
        'output: "dist/thesis.pdf"',
        'layout:',
        '  format: Letter',
        '  margin:',
        '    left: "3.5cm"',
        'styles:',
        '  - "styles/thesis.css"',
        'sections:',
        '  frontmatter:',
        '    - front/cover.md',
        '    - toc',
        '  mainmatter:',
        '    - part: "Part I"',
        '      chapters:',
        '        - chapters/01.md',
        '        - chapters/02.md',
        '  backmatter:',
        '    - bibliography',
      ].join('\n'),
    );

    const manifest = loadBookManifest(manifestPath);
    assert.equal(manifest.title, 'My Thesis');
    assert.equal(manifest.author, 'Jane Doe');
    assert.equal(manifest.output, path.join(bookDir, 'dist', 'thesis.pdf'));
    assert.equal(manifest.exportDefaults.format, 'Letter');
    assert.equal(manifest.exportDefaults.margin?.left, '3.5cm');
    assert.deepEqual(manifest.exportDefaults.styles, [path.join(bookDir, 'styles', 'thesis.css')]);
    assert.deepEqual(manifest.sections.frontmatter, ['front/cover.md', 'toc']);
    assert.deepEqual(manifest.sections.mainmatter, [{ part: 'Part I', chapters: ['chapters/01.md', 'chapters/02.md'] }]);
    assert.deepEqual(manifest.sections.backmatter, ['bibliography']);
  });

  it('throws an actionable error when a referenced chapter file does not exist', () => {
    const bookDir = path.join(tmpRoot, 'missing-chapter');
    fs.mkdirSync(bookDir, { recursive: true });
    const manifestPath = path.join(bookDir, 'book.yaml');
    fs.writeFileSync(
      manifestPath,
      [
        'sections:',
        '  mainmatter:',
        '    - chapters/99-missing.md',
      ].join('\n'),
    );

    assert.throws(
      () => loadBookManifest(manifestPath),
      /chapters\/99-missing\.md/,
    );
  });

  it('resolves book export targets from book.yaml, non-markdown files, or workspace fallback', () => {
    const bookDir = path.join(tmpRoot, 'export-target');
    const chaptersDir = path.join(bookDir, 'chapters');
    fs.mkdirSync(chaptersDir, { recursive: true });
    const manifestPath = path.join(bookDir, 'book.yaml');
    const chapterPath = path.join(chaptersDir, '01.md');
    fs.writeFileSync(manifestPath, 'sections:\n  mainmatter:\n    - chapters/01.md');
    fs.writeFileSync(chapterPath, '# Ch 1');

    // Exporting book while book.yaml is the active editor (YAML language)
    const fromManifest = resolveBookExportTarget({
      mode: 'book',
      activeFilePath: manifestPath,
      activeLanguageId: 'yaml',
      workspaceRoot: tmpRoot,
    });
    assert.deepEqual(fromManifest, {
      ok: true,
      manifestPath,
      targetFilePath: manifestPath,
    });

    // Exporting book with no active editor using workspace fallback
    const fromFallback = resolveBookExportTarget({
      mode: 'book',
      workspaceRoot: tmpRoot,
      fallbackManifestPath: manifestPath,
    });
    assert.deepEqual(fromFallback, {
      ok: true,
      manifestPath,
      targetFilePath: manifestPath,
    });

    // Exporting chapter still requires a markdown document when no node override is passed
    const chapterFromYaml = resolveBookExportTarget({
      mode: 'chapter',
      activeFilePath: manifestPath,
      activeLanguageId: 'yaml',
      workspaceRoot: tmpRoot,
    });
    assert.deepEqual(chapterFromYaml, { ok: false, reason: 'not-markdown' });

    // Exporting chapter from an active markdown file succeeds
    const chapterFromMd = resolveBookExportTarget({
      mode: 'chapter',
      activeFilePath: chapterPath,
      activeLanguageId: 'markdown',
      workspaceRoot: tmpRoot,
    });
    assert.deepEqual(chapterFromMd, {
      ok: true,
      manifestPath,
      targetFilePath: chapterPath,
    });
  });
});
