import assert from 'assert';
import fs from 'fs';
import path from 'path';
import * as vscode from 'vscode';

const FIXTURES_DIR = path.resolve(__dirname, 'fixtures');
const EXPECTED_DIR = path.resolve(__dirname, 'expected');

function normalizeHtml(html: string): string {
  return html
    .replace(/\r\n?/g, '\n')
    .replace(/file:\/\/\/[^\s"'<>]*/g, 'file:///NORMALIZED_PATH')
    .replace(/\d{4}-\d{2}-\d{2}/g, 'YYYY-MM-DD')
    .replace(/\d{2}:\d{2}:\d{2}/g, 'HH:MM:SS');
}

async function executeMarkdownPdfCommand(mdFileName: string, command: string): Promise<void> {
  const mdPath = path.resolve(FIXTURES_DIR, mdFileName);
  const doc = await vscode.workspace.openTextDocument(mdPath);
  await vscode.window.showTextDocument(doc);
  await vscode.commands.executeCommand(command);
  await new Promise<void>((resolve) => setTimeout(resolve, 2000));
}

function waitForFile(filePath: string, maxWait = 30000): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (fs.existsSync(filePath)) {
      resolve();
      return;
    }

    const interval = 500;
    let waited = 0;
    const timer = setInterval(() => {
      waited += interval;
      if (fs.existsSync(filePath)) {
        clearInterval(timer);
        resolve();
      } else if (waited >= maxWait) {
        clearInterval(timer);
        reject(new Error(`File not found after ${maxWait}ms: ${filePath}`));
      }
    }, interval);
  });
}

function safeDelete(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (error) {
    // Ignore cleanup failures to avoid masking test failures.
  }
}

interface HtmlFeature {
  name: string;
  expectedName?: string;
}

const HTML_FEATURES: HtmlFeature[] = [
  { name: 'plantuml' },
  { name: 'syntax-highlighting' },
  { name: 'emoji' },
  { name: 'checkbox' },
  { name: 'container' },
  { name: 'include' },
  { name: 'mermaid' },
  { name: 'plantuml-custom-marker' },
  { name: 'plantuml-fence' },
  { name: 'frontmatter-breaks' },
  { name: 'frontmatter-no-emoji' },
  { name: 'breaks' },
  { name: 'image' },
  { name: 'include-codeblock' },
  { name: 'math' },
  { name: 'math-disabled' },
  { name: 'page-break' },
];

suite('Integration HTML Snapshot Tests', () => {
  const originalListeners: ((...args: unknown[]) => void)[] = [];

  suiteSetup(function () {
    originalListeners.push(...(process.listeners('uncaughtException') as ((...args: unknown[]) => void)[]));
    process.removeAllListeners('uncaughtException');
    process.on('uncaughtException', (error: Error) => {
      if (error.message && error.message.includes('spawn java ENOENT')) {
        return;
      }
      throw error;
    });
  });

  suiteTeardown(function () {
    process.removeAllListeners('uncaughtException');
    originalListeners.forEach((listener) => process.on('uncaughtException', listener as NodeJS.UncaughtExceptionListener));
  });

  HTML_FEATURES.forEach(({ name, expectedName = name }) => {
    test(`${name}: HTML snapshot matches expected`, async function () {
      this.timeout(60000);

      const mdFile = `${name}.md`;
      const generatedHtmlPath = path.resolve(FIXTURES_DIR, `${name}.html`);
      const expectedHtmlPath = path.resolve(EXPECTED_DIR, `${expectedName}.html`);

      try {
        await executeMarkdownPdfCommand(mdFile, 'extension.markdown-pdf.html');
        await waitForFile(generatedHtmlPath);

        const generatedHtml = normalizeHtml(fs.readFileSync(generatedHtmlPath, 'utf-8'));
        const expectedHtml = normalizeHtml(
          fs.readFileSync(expectedHtmlPath, 'utf-8')
            .replace(`<title>${expectedName}.md</title>`, `<title>${name}.md</title>`)
        );
        assert.strictEqual(generatedHtml, expectedHtml);
      } finally {
        safeDelete(generatedHtmlPath);
      }
    });
  });
});

suite('Visual Inspection Tests', () => {
  const TMP_DIR = path.resolve(__dirname, '..', '..', 'tmp');
  const srcMd = path.resolve(FIXTURES_DIR, '_all-features.md');
  const srcPdf = path.resolve(FIXTURES_DIR, '_all-features.pdf');

  suiteSetup(function () {
    fs.mkdirSync(TMP_DIR, { recursive: true });

    const contents = HTML_FEATURES.map(({ name }) => {
      const filePath = path.resolve(FIXTURES_DIR, `${name}.md`);
      return fs.readFileSync(filePath, 'utf-8');
    });
    fs.writeFileSync(srcMd, contents.join('\n\n---\n\n'), 'utf-8');
  });

  suiteTeardown(function () {
    safeDelete(srcMd);
    safeDelete(srcPdf);
  });

  test('generates combined PDF for visual inspection', async function () {
    this.timeout(60000);

    await executeMarkdownPdfCommand('_all-features.md', 'extension.markdown-pdf.pdf');
    await waitForFile(srcPdf);

    fs.copyFileSync(srcMd, path.resolve(TMP_DIR, '_all-features.md'));
    fs.copyFileSync(srcPdf, path.resolve(TMP_DIR, '_all-features.pdf'));

    const stat = fs.statSync(path.resolve(TMP_DIR, '_all-features.pdf'));
    assert.ok(stat.size > 0, 'PDF file should not be empty');
  });
});

suite('Error Handling Tests', () => {
  test('should not crash when run on a non-markdown file', async function () {
    this.timeout(30000);

    const txtPath = path.resolve(FIXTURES_DIR, '_error-test.txt');
    fs.writeFileSync(txtPath, 'This is not markdown', 'utf-8');

    try {
      const doc = await vscode.workspace.openTextDocument(txtPath);
      await vscode.window.showTextDocument(doc);

      await assert.doesNotReject(async () => {
        await vscode.commands.executeCommand('extension.markdown-pdf.html');
      });

      await new Promise<void>((resolve) => setTimeout(resolve, 2000));
      assert.ok(!fs.existsSync(txtPath.replace('.txt', '.html')), 'HTML file should not be generated for .txt input');
    } finally {
      safeDelete(txtPath);
    }
  });

  test('should continue conversion when include target is missing', async function () {
    this.timeout(60000);

    const generatedHtmlPath = path.resolve(FIXTURES_DIR, 'include-missing.html');

    try {
      await executeMarkdownPdfCommand('include-missing.md', 'extension.markdown-pdf.html');
      await waitForFile(generatedHtmlPath);

      const generatedHtml = fs.readFileSync(generatedHtmlPath, 'utf-8');
      assert.ok(
        generatedHtml.includes('INCLUDE ERROR'),
        'HTML should contain INCLUDE ERROR for missing file'
      );
      assert.ok(
        generatedHtml.includes('nonexistent.md'),
        'HTML should reference the missing filename'
      );
      assert.ok(
        generatedHtml.includes('<p>After include</p>'),
        'HTML should contain content after the missing include'
      );
    } finally {
      safeDelete(generatedHtmlPath);
    }
  });

  test('should not crash when run on an untitled document', async function () {
    this.timeout(30000);

    const doc = await vscode.workspace.openTextDocument({ language: 'markdown', content: '# Untitled' });
    await vscode.window.showTextDocument(doc);

    await assert.doesNotReject(async () => {
      await vscode.commands.executeCommand('extension.markdown-pdf.html');
    });

    await new Promise<void>((resolve) => setTimeout(resolve, 2000));
  });
});

suite('Book Project Assembly Tests', () => {
  test('should export full book from nested chapter and single chapter draft', async function () {
    this.timeout(60000);

    const bookDir = path.resolve(FIXTURES_DIR, '_tmp-book-test');
    const chaptersDir = path.join(bookDir, 'chapters');
    const ch1Path = path.join(chaptersDir, '01-intro.md');
    const ch2Path = path.join(chaptersDir, '02-methods.md');
    const manifestPath = path.join(bookDir, 'book.yaml');
    const bookOutHtml = path.join(bookDir, 'compiled-book.html');
    const ch2DraftHtml = path.join(chaptersDir, '02-methods.html');

    fs.mkdirSync(chaptersDir, { recursive: true });
    fs.writeFileSync(ch1Path, '---\ntitle: Ignored\n---\n# Intro\n\nChapter one body.\n');
    fs.writeFileSync(ch2Path, '# Methods\n\nChapter two body.\n');
    fs.writeFileSync(
      manifestPath,
      [
        'title: "Integration Test Book"',
        'author: "Test Author"',
        'output: "compiled-book.pdf"',
        'sections:',
        '  mainmatter:',
        '    - chapters/01-intro.md',
        '    - chapters/02-methods.md',
      ].join('\n'),
    );

    const config = vscode.workspace.getConfiguration('markdown-pdf');
    const prevType = config.get('type');
    try {
      await config.update('type', ['html'], vscode.ConfigurationTarget.Global);
      const doc = await vscode.workspace.openTextDocument(ch2Path);
      await vscode.window.showTextDocument(doc);

      await vscode.commands.executeCommand('extension.markdown-pdf.exportBook');
      await waitForFile(bookOutHtml);
      const bookHtml = fs.readFileSync(bookOutHtml, 'utf-8');
      assert.ok(bookHtml.includes('<title>Integration Test Book</title>'), 'Book HTML should use book.yaml title');
      assert.ok(bookHtml.includes('data-chapter-index="1"'), 'Book HTML should contain chapter 1');
      assert.ok(bookHtml.includes('data-chapter-index="2"'), 'Book HTML should contain chapter 2');

      await vscode.commands.executeCommand('extension.markdown-pdf.exportChapter');
      await waitForFile(ch2DraftHtml);
      const draftHtml = fs.readFileSync(ch2DraftHtml, 'utf-8');
      assert.ok(draftHtml.includes('data-chapter-index="2"'), 'Chapter draft should preserve chapter index 2');
      assert.ok(!draftHtml.includes('data-chapter-index="1"'), 'Chapter draft should omit chapter 1');
    } finally {
      await config.update('type', prevType, vscode.ConfigurationTarget.Global);
      fs.rmSync(bookDir, { recursive: true, force: true });
    }
  });

  test('should export academic thesis book with footnotes, citations, crossrefs, and lists', async function () {
    this.timeout(60000);

    const bookDir = path.resolve(FIXTURES_DIR, '_tmp-thesis-test');
    const chaptersDir = path.join(bookDir, 'chapters');
    const ch1Path = path.join(chaptersDir, '01-intro.md');
    const ch2Path = path.join(chaptersDir, '02-results.md');
    const bibPath = path.join(bookDir, 'refs.bib');
    const manifestPath = path.join(bookDir, 'book.yaml');
    const outHtml = path.join(bookDir, 'thesis.html');

    fs.mkdirSync(chaptersDir, { recursive: true });
    fs.writeFileSync(
      bibPath,
      '@article{smith2020,\n  author = {Jane Smith},\n  title = {Thesis Tools},\n  journal = {J. Tools},\n  year = {2020}\n}\n',
    );
    fs.writeFileSync(
      ch1Path,
      '# Introduction {#sec:intro}\n\nPrior work [@smith2020] and note[^1]. See @fig:res and @eq:einstein.\n\n[^1]: Footnote text.\n',
    );
    fs.writeFileSync(
      ch2Path,
      '# Results\n\n![Accuracy](acc.png){#fig:res}\n\n: Metrics {#tbl:met}\n\n| M | V |\n|---|---|\n| A | 1 |\n\n$$\nE = mc^2 \\label{eq:einstein}\n$$\n',
    );
    fs.writeFileSync(
      manifestPath,
      [
        'title: "Academic Thesis"',
        'output: "thesis.pdf"',
        'academic:',
        '  numbering: chapter',
        '  sectionNumbers: true',
        '  tocDepth: 2',
        '  bibliography: refs.bib',
        '  csl: apa',
        'sections:',
        '  frontmatter:',
        '    - toc',
        '    - lof',
        '    - lot',
        '  mainmatter:',
        '    - chapters/01-intro.md',
        '    - chapters/02-results.md',
        '  backmatter:',
        '    - bibliography',
      ].join('\n'),
    );

    const config = vscode.workspace.getConfiguration('markdown-pdf');
    const prevType = config.get('type');
    try {
      await config.update('type', ['html'], vscode.ConfigurationTarget.Global);
      const doc = await vscode.workspace.openTextDocument(ch1Path);
      await vscode.window.showTextDocument(doc);

      await vscode.commands.executeCommand('extension.markdown-pdf.exportBook');
      await waitForFile(outHtml);
      const html = fs.readFileSync(outHtml, 'utf-8');

      assert.ok(html.includes('<nav class="toc">'), 'Should include generated TOC');
      assert.ok(html.includes('<nav class="lof">'), 'Should include generated LOF');
      assert.ok(html.includes('<nav class="lot">'), 'Should include generated LOT');
      assert.ok(html.includes('Figure 2.1'), 'Should resolve forward cross-chapter figure ref');
      assert.ok(html.includes('Equation (2.1)'), 'Should resolve forward cross-chapter equation ref');
      assert.ok(html.includes('<section class="footnotes">'), 'Should render footnotes');
      assert.ok(html.includes('<section class="bibliography">'), 'Should render bibliography');
      assert.ok(html.includes('Thesis Tools'), 'Should include cited BibTeX entry');
    } finally {
      await config.update('type', prevType, vscode.ConfigurationTarget.Global);
      fs.rmSync(bookDir, { recursive: true, force: true });
    }
  });

  test('should export paged thesis PDF with Paged.js and thesis preset', async function () {
    this.timeout(90000);

    const bookDir = path.resolve(FIXTURES_DIR, '_tmp-paged-test');
    const ch1Path = path.join(bookDir, 'ch1.md');
    const manifestPath = path.join(bookDir, 'book.yaml');
    const outPdf = path.join(bookDir, 'paged-thesis.pdf');

    fs.mkdirSync(bookDir, { recursive: true });
    fs.writeFileSync(
      ch1Path,
      '# Chapter One\n\nBody text with footnote[^1].\n\n[^1]: Bottom-of-page note.\n',
    );
    fs.writeFileSync(
      manifestPath,
      [
        'title: "Paged Thesis"',
        'output: "paged-thesis.pdf"',
        'layout:',
        '  engine: paged',
        '  preset: thesis',
        '  duplex: true',
        'sections:',
        '  frontmatter:',
        '    - toc',
        '  mainmatter:',
        '    - ch1.md',
      ].join('\n'),
    );

    const config = vscode.workspace.getConfiguration('markdown-pdf');
    const prevType = config.get('type');
    try {
      await config.update('type', ['pdf'], vscode.ConfigurationTarget.Global);
      const doc = await vscode.workspace.openTextDocument(ch1Path);
      await vscode.window.showTextDocument(doc);

      await vscode.commands.executeCommand('extension.markdown-pdf.exportBook');
      await waitForFile(outPdf, 60000);
      const pdfBytes = fs.readFileSync(outPdf);
      assert.ok(pdfBytes.length > 1000, 'Generated paged PDF should be non-empty');
      assert.strictEqual(pdfBytes.subarray(0, 4).toString('ascii'), '%PDF', 'Output must be a valid PDF');
    } finally {
      await config.update('type', prevType, vscode.ConfigurationTarget.Global);
      fs.rmSync(bookDir, { recursive: true, force: true });
    }
  });

  test('should provide book authoring completions, definitions, and diagnostics', async function () {
    this.timeout(60000);

    const bookDir = path.resolve(FIXTURES_DIR, '_tmp-authoring-test');
    const ch1Path = path.join(bookDir, 'ch1.md');
    const bibPath = path.join(bookDir, 'refs.bib');
    const manifestPath = path.join(bookDir, 'book.yaml');

    fs.mkdirSync(bookDir, { recursive: true });
    fs.writeFileSync(path.join(bookDir, 'ok.png'), '');
    fs.writeFileSync(
      bibPath,
      '@article{smith2020,\n  author={Jane Smith},\n  year={2020},\n  title={Book Tools}\n}\n',
    );
    fs.writeFileSync(
      ch1Path,
      [
        '# Intro',
        '',
        '![Ok](ok.png){#fig:ok}',
        '',
        'See @fig:ok and @fig:missing and [@smith2020].',
        'Type @fig:',
      ].join('\n'),
    );
    fs.writeFileSync(
      manifestPath,
      'academic:\n  bibliography: refs.bib\nsections:\n  mainmatter:\n    - ch1.md\n',
    );

    try {
      const doc = await vscode.workspace.openTextDocument(ch1Path);
      await vscode.window.showTextDocument(doc);
      await vscode.commands.executeCommand('extension.markdown-pdf.refreshBookOutline');
      await new Promise<void>((resolve) => setTimeout(resolve, 400));

      const compPos = new vscode.Position(5, 'Type @fig:'.length);
      const completions = await vscode.commands.executeCommand<vscode.CompletionList>(
        'vscode.executeCompletionItemProvider',
        doc.uri,
        compPos,
      );
      assert.ok(completions.items.some((i) => i.label === 'fig:ok'), 'Should suggest fig:ok');

      const defPos = new vscode.Position(4, 'See @fig:'.length);
      const defs = await vscode.commands.executeCommand<vscode.Location[]>(
        'vscode.executeDefinitionProvider',
        doc.uri,
        defPos,
      );
      assert.ok(defs.length > 0 && defs[0].range.start.line === 2, 'Should jump to fig:ok on line 2');

      const diags = vscode.languages.getDiagnostics(doc.uri);
      assert.ok(diags.some((d) => d.message.includes('fig:missing')), 'Should flag unresolved @fig:missing');
    } finally {
      fs.rmSync(bookDir, { recursive: true, force: true });
    }
  });
});
