// VS Code extension entry point: registers markdown-pdf commands and drives
// the markdown-to-HTML/PDF/image conversion workflow via puppeteer-core.
import * as vscode from 'vscode';
import path from 'path';
import fs from 'fs';
import os from 'os';
import * as utils from './utils';
import * as chromiumResolver from './chromium-resolver';
import * as logger from './logger';
import * as diagnostics from './diagnostics';
import { installSanitizeRules } from './markdown-it-sanitize';
import hljs from 'highlight.js';
import markdownIt from 'markdown-it';
import { markdownItCheckbox } from './markdown-it-checkbox';
import { full as markdownItEmojiFull } from 'markdown-it-emoji';
import { markdownItNamedHeaders } from './markdown-it-named-headers';
import markdownItContainer from 'markdown-it-container';
import markdownItPlantuml from 'markdown-it-plantuml';
import markdownItKatex from '@vscode/markdown-it-katex';
import { mathFencePlugin } from './markdown-it-math-fence';
import { mathBracketsPlugin } from './markdown-it-math-brackets';
import { renderMath } from './math-renderer';
import { markdownItInclude } from './markdown-it-include';
import { markdownItFootnotes } from './markdown-it-footnotes';
import { AcademicConfig, AcademicIndex, AcademicNumberingMode, indexMarkdownSource } from './academic-index';
import { markdownItCrossref } from './markdown-it-crossref';
import { markdownItLists } from './markdown-it-lists';
import { CitationManager, markdownItCitations } from './citations';
import { BookAcademicConfig, discoverBookManifest, loadBookManifest, MANIFEST_FILENAMES, resolveBookExportTarget } from './book-manifest';
import { assembleBook } from './book-assembler';
import { BookAuthoringController } from './book-vscode-adapter';
import { BookTreeNode } from './book-tree-view';
import puppeteer from 'puppeteer-core';

const EXTENSION_ROOT = path.join(__dirname, '..');
let INSTALL_CHECK = false;
let extensionContext: vscode.ExtensionContext | null = null;
let bookController: BookAuthoringController | null = null;
const CLOSE_BROWSER_TIMEOUT_MS = 5000;

function getExtensionCacheDir(): string {
  if (!extensionContext) {
    return '';
  }

  if (extensionContext.globalStorageUri && extensionContext.globalStorageUri.fsPath) {
    return extensionContext.globalStorageUri.fsPath;
  }

  if (extensionContext.globalStoragePath) {
    return extensionContext.globalStoragePath;
  }

  return '';
}

/** Reads markdown-pdf.chromium.autoDownload (default: true). */
function getAutoDownload(): boolean {
  const chromium = vscode.workspace.getConfiguration('markdown-pdf')['chromium'];
  if (chromium && typeof chromium === 'object' && typeof chromium.autoDownload === 'boolean') {
    return chromium.autoDownload;
  }
  return true;
}

/** Collects a host environment snapshot for diagnostics. */
function collectEnvironment(): diagnostics.EnvironmentInfo {
  return {
    extensionVersion: extensionContext?.extension.packageJSON.version ?? 'unknown',
    vscodeVersion: vscode.version,
    platform: process.platform,
    osRelease: os.release(),
    arch: process.arch,
    nodeVersion: process.version,
    puppeteerCoreVersion: chromiumResolver.getPuppeteerCoreVersion(),
    expectedChromeBuildId: chromiumResolver.getExpectedBuildId(),
  };
}

/** Outputs an environment snapshot and current settings to the channel, then reveals it. */
function outputDiagnostics(): void {
  const env = collectEnvironment();
  const homeDir = os.homedir();
  const config = vscode.workspace.getConfiguration('markdown-pdf');
  logger.logInfo(diagnostics.buildEnvironmentBlock(env));
  logger.logInfo([
    '--- Settings ---',
    'type: ' + JSON.stringify(config['type']),
    'sanitize: ' + (config['sanitize'] || 'gfm'),
    'executablePath: ' + diagnostics.orNotSet(diagnostics.maskHomePath(config['executablePath'] || '', homeDir)),
    'chromium.autoDownload: ' + String(getAutoDownload()),
    'outputDirectory: ' + diagnostics.orNotSet(diagnostics.maskHomePath(config['outputDirectory'] || '', homeDir)),
  ].join('\n'));
  logger.showLog();
}

/** Activates the extension: registers markdown-pdf commands and wires the convert-on-save handler. */
export function activate(context: vscode.ExtensionContext): void {
  extensionContext = context;
  logger.initializeLogger(
    context,
    () => vscode.window.createOutputChannel('Markdown PDF', { log: true })
  );
  init();

  const commands = [
    vscode.commands.registerCommand('extension.markdown-pdf.settings', async function () { await markdownPdf('settings'); }),
    vscode.commands.registerCommand('extension.markdown-pdf.pdf', async function () { await markdownPdf('pdf'); }),
    vscode.commands.registerCommand('extension.markdown-pdf.html', async function () { await markdownPdf('html'); }),
    vscode.commands.registerCommand('extension.markdown-pdf.png', async function () { await markdownPdf('png'); }),
    vscode.commands.registerCommand('extension.markdown-pdf.jpeg', async function () { await markdownPdf('jpeg'); }),
    vscode.commands.registerCommand('extension.markdown-pdf.all', async function () { await markdownPdf('all'); }),
    vscode.commands.registerCommand('extension.markdown-pdf.diagnostics', outputDiagnostics),
    vscode.commands.registerCommand('extension.markdown-pdf.exportBook', async function (arg?: vscode.Uri | BookTreeNode) {
      const overridePath = arg instanceof vscode.Uri ? arg.fsPath : arg?.filePath;
      await exportBookProject('book', overridePath);
    }),
    vscode.commands.registerCommand('extension.markdown-pdf.exportChapter', async function (node?: BookTreeNode) { await exportBookProject('chapter', node?.filePath); }),
  ];
  commands.forEach(function (command) {
    context.subscriptions.push(command);
  });

  bookController = new BookAuthoringController(context);

  const isConvertOnSave = vscode.workspace.getConfiguration('markdown-pdf')['convertOnSave'];
  if (isConvertOnSave) {
    const disposable_onsave = vscode.workspace.onDidSaveTextDocument(function () { markdownPdfOnSave(); });
    context.subscriptions.push(disposable_onsave);
  }
}

// this method is called when your extension is deactivated
/** Deactivates the extension. Currently a no-op; kept for VS Code API compatibility. */
export function deactivate(): void {
}

interface AcademicRuntimeContext {
  config: AcademicConfig;
  footnotes: boolean;
  footnoteMode?: 'endnote' | 'paged';
  index?: AcademicIndex;
  chapterIndex?: number;
  citationManager?: CitationManager;
  citedKeys?: Set<string>;
}

function resolveAcademicSettings(
  uri: vscode.Uri | undefined,
  frontMatter: Record<string, unknown>,
  bookAcademic?: BookAcademicConfig,
): { config: AcademicConfig; footnotes: boolean; bibliography: string[]; csl: string } {
  const cfg = vscode.workspace.getConfiguration('markdown-pdf.academic', uri);
  const fmBib = frontMatter['bibliography'];
  let bibliography: string[] = [];
  if (typeof fmBib === 'string' && fmBib.trim()) {
    bibliography = [fmBib.trim()];
  } else if (Array.isArray(fmBib) && fmBib.every((b) => typeof b === 'string')) {
    bibliography = fmBib.map((b) => b.trim()).filter(Boolean);
  } else if (bookAcademic?.bibliography && bookAcademic.bibliography.length > 0) {
    bibliography = bookAcademic.bibliography;
  } else {
    const settingBib = cfg.get<string>('bibliography', '');
    if (typeof settingBib === 'string' && settingBib.trim()) {
      bibliography = [settingBib.trim()];
    }
  }

  const numberingRaw = (typeof frontMatter['numbering'] === 'string' ? frontMatter['numbering'] : undefined)
    ?? bookAcademic?.numbering
    ?? cfg.get<AcademicNumberingMode>('numbering', 'flat');
  const numbering: AcademicNumberingMode = (numberingRaw === 'chapter' || numberingRaw === 'flat' || numberingRaw === 'none')
    ? numberingRaw
    : 'flat';

  const sectionNumbers = typeof frontMatter['sectionNumbers'] === 'boolean'
    ? frontMatter['sectionNumbers']
    : (bookAcademic?.sectionNumbers ?? cfg.get<boolean>('sectionNumbers', false));

  const tocDepth = typeof frontMatter['tocDepth'] === 'number' && frontMatter['tocDepth'] >= 1
    ? Math.floor(frontMatter['tocDepth'])
    : (bookAcademic?.tocDepth ?? cfg.get<number>('tocDepth', 3));

  const footnotes = typeof frontMatter['footnotes'] === 'boolean'
    ? frontMatter['footnotes']
    : (bookAcademic?.footnotes ?? cfg.get<boolean>('footnotes', true));

  const csl = (typeof frontMatter['csl'] === 'string' && frontMatter['csl'].trim())
    ? frontMatter['csl'].trim()
    : (bookAcademic?.csl ?? cfg.get<string>('csl', 'apa'));

  return {
    config: { numbering, sectionNumbers, tocDepth },
    footnotes,
    bibliography,
    csl,
  };
}
function readWorkspaceExportSettings(uri: vscode.Uri, fallbackTitle: string): utils.DocumentExportSettings {
  const docConfig = vscode.workspace.getConfiguration('markdown-pdf', uri);
  const rootConfig = vscode.workspace.getConfiguration('markdown-pdf');
  const layoutConfig = vscode.workspace.getConfiguration('markdown-pdf.layout', uri);
  const engine = layoutConfig.get<string>('engine', 'standard');
  const preset = layoutConfig.get<string>('preset', 'none');
  return {
    title: fallbackTitle,
    format: docConfig['format'] || 'A4',
    width: docConfig['width'] || '',
    height: docConfig['height'] || '',
    orientation: docConfig['orientation'] || '',
    margin: {
      top: docConfig['margin']['top'] || '',
      right: docConfig['margin']['right'] || '',
      bottom: docConfig['margin']['bottom'] || '',
      left: docConfig['margin']['left'] || '',
    },
    displayHeaderFooter: docConfig['displayHeaderFooter'],
    headerTemplate: docConfig['headerTemplate'] || '',
    footerTemplate: docConfig['footerTemplate'] || '',
    styles: Array.isArray(rootConfig['styles']) ? rootConfig['styles'] : [],
    outline: typeof rootConfig['outline'] === 'boolean' ? rootConfig['outline'] : true,
    layoutEngine: engine === 'paged' ? 'paged' : 'standard',
    layoutPreset: (preset === 'thesis' || preset === 'book' || preset === 'novel') ? preset : 'none',
    duplex: layoutConfig.get<boolean>('duplex', false),
  };
}

async function exportBookProject(mode: 'book' | 'chapter', overrideFilePath?: string, optionType = 'settings'): Promise<void> {
  try {
    const editor = vscode.window.activeTextEditor;
    const activeUri = editor?.document.uri;
    const activeFilePath = activeUri?.scheme === 'file' ? activeUri.fsPath : undefined;
    const targetUri = overrideFilePath ? vscode.Uri.file(overrideFilePath) : activeUri;
    const workspaceFolder = targetUri ? vscode.workspace.getWorkspaceFolder(targetUri) : undefined;

    let fallbackManifestPath = bookController?.getActiveManifestPath();
    if (mode === 'book' && !fallbackManifestPath) {
      const manifests = await vscode.workspace.findFiles('**/{markdown-pdf.book.yaml,book.yaml}', '**/node_modules/**', 1);
      if (manifests.length > 0) {
        fallbackManifestPath = manifests[0].fsPath;
      }
    }

    const target = resolveBookExportTarget({
      mode,
      overridePath: overrideFilePath,
      activeFilePath,
      activeLanguageId: editor?.document.languageId,
      workspaceRoot: workspaceFolder?.uri.fsPath,
      fallbackManifestPath,
    });

    if (!target.ok) {
      if (target.reason === 'no-editor') {
        logger.logWarn('Book export aborted: no active editor.');
        vscode.window.showWarningMessage('No active Editor!');
      } else if (target.reason === 'not-markdown') {
        logger.logWarn('Book export aborted: active document is not markdown.');
        vscode.window.showWarningMessage('It is not a markdown mode!');
      } else {
        vscode.window.showWarningMessage('No book.yaml or markdown-pdf.book.yaml found in workspace.');
      }
      return;
    }

    const manifestPath = target.manifestPath;
    const mdfilename = target.targetFilePath;
    const uri = vscode.Uri.file(mdfilename);
    if (!utils.isExistsPath(mdfilename)) {
      vscode.window.showWarningMessage('Please save the file to a local folder before exporting.');
      return;
    }

    const manifest = loadBookManifest(manifestPath);
    const types = utils.resolveExportTypes(optionType, vscode.workspace.getConfiguration('markdown-pdf')['type']);
    if (!types || types.length === 0) {
      reportError({ operation: 'Unsupported output format. Supported: html, pdf, png, jpeg.', where: 'exportBookProject()' });
      return;
    }

    const typesFormat = ['html', 'pdf', 'png', 'jpeg'];
    const sanitizeMode = (vscode.workspace.getConfiguration('markdown-pdf')['sanitize'] || 'gfm') as utils.SanitizeMode;
    const env = collectEnvironment();
    const homeDir = os.homedir();
    let sanitizeReport: utils.SanitizeReport = { removedElements: [], strippedAttributes: [] };

    const baseOutputPath = mode === 'book'
      ? (manifest.output || path.join(manifest.bookRoot, path.basename(manifest.bookRoot) + '.pdf'))
      : mdfilename;
    const baseOutputExt = path.extname(baseOutputPath) || '.pdf';
    const baseOutputUri = vscode.Uri.file(baseOutputPath);

    for (const type of types) {
      if (typesFormat.indexOf(type) < 0) {
        reportError({ operation: 'Unsupported output format. Supported: html, pdf, png, jpeg.', where: 'exportBookProject()' });
        return;
      }

      const outFilename = baseOutputPath.slice(0, baseOutputPath.length - baseOutputExt.length) + '.' + type;
      const ctx: diagnostics.ConvertContext = {
        sourceFile: mode === 'book' ? manifest.manifestPath : mdfilename,
        outputType: type,
        executablePath: vscode.workspace.getConfiguration('markdown-pdf')['executablePath'] || '',
        autoDownload: getAutoDownload(),
        outputDirectory: vscode.workspace.getConfiguration('markdown-pdf')['outputDirectory'] || '',
        sanitize: sanitizeMode,
      };
      logger.logInfo(diagnostics.buildStartDiagnostics(env, ctx, homeDir));

      const academicResolved = resolveAcademicSettings(baseOutputUri, {}, {
        numbering: 'chapter',
        ...(manifest.academic ?? {}),
      });
      const academicIndex = new AcademicIndex(academicResolved.config);
      const citedKeys = new Set<string>();
      const citationManager = academicResolved.bibliography.length > 0
        ? CitationManager.create({
            bibFiles: academicResolved.bibliography,
            style: academicResolved.csl,
            baseDir: manifest.bookRoot,
            onMissingKey: (key) => logger.logWarn('Missing citation key: @' + key),
          })
        : undefined;

      const pass1Md = markdownIt({ html: true });
      pass1Md.use(markdownItKatex, { enableBareBlocks: true, enableMathBlockInHtml: false });

      const bookBaseSettings = readWorkspaceExportSettings(baseOutputUri, path.basename(baseOutputPath));
      const bookResolvedPreview = utils.resolveDocumentConfig(bookBaseSettings, {}, manifest.exportDefaults);
      const bookFootnoteMode: 'endnote' | 'paged' = bookResolvedPreview.layoutEngine === 'paged' ? 'paged' : 'endnote';

      const assembled = assembleBook({
        manifest,
        chapterPath: mode === 'chapter' ? mdfilename : undefined,
        academicIndex,
        citationManager,
        citedKeys,
        indexChapter: (body, _filePath, chIdx) => {
          indexMarkdownSource(pass1Md, body, academicIndex, chIdx);
        },
        renderMarkdown: (body, filePath, chCtx) => {
          const res = convertMarkdownToHtml(filePath, type, { data: {}, content: body }, ctx, homeDir, {
            config: academicResolved.config,
            footnotes: academicResolved.footnotes,
            footnoteMode: bookFootnoteMode,
            index: academicIndex,
            chapterIndex: chCtx?.chapterIndex ?? 1,
            citationManager,
            citedKeys,
          });
          if (res) {
            sanitizeReport.removedElements.push(...res.report.removedElements);
            sanitizeReport.strippedAttributes.push(...res.report.strippedAttributes);
            return res.html;
          }
          return '';
        },
      });

      let bodyHtml = assembled.html;
      let frontMatter: Record<string, unknown> = assembled.activeChapterFrontMatter;

      if (mode === 'chapter' && !assembled.chapterFound) {
        vscode.window.showWarningMessage(
          `Current file '${path.basename(mdfilename)}' is not listed in ${path.basename(manifest.manifestPath)}; exporting standalone with book defaults.`
        );
        const doc = await vscode.workspace.openTextDocument(uri);
        const parsed = utils.parseFrontMatter(doc.getText());
        frontMatter = parsed.data;
        const converted = convertMarkdownToHtml(mdfilename, type, parsed, ctx, homeDir);
        if (!converted) {
          continue;
        }
        sanitizeReport = converted.report;
        bodyHtml = converted.html;
      }

      const baseSettings = readWorkspaceExportSettings(
        baseOutputUri,
        path.basename(baseOutputPath),
      );
      const resolvedConfig = utils.resolveDocumentConfig(
        baseSettings,
        mode === 'book' ? {} : frontMatter,
        manifest.exportDefaults,
      );

      const html = makeHtml(bodyHtml, baseOutputUri, resolvedConfig, ctx, homeDir);
      if (html === undefined) {
        continue;
      }
      await exportPdf(html, outFilename, type, baseOutputUri, ctx, homeDir, resolvedConfig);
    }

    notifySanitize(sanitizeReport, sanitizeMode, false);
  } catch (error) {
    reportError({ operation: EXPORT_FAILED_MSG, where: 'exportBookProject()', error });
  }
}

async function markdownPdf(option_type: string, isOnSave = false): Promise<void> {

  try {

    // check active window
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      logger.logWarn('Export aborted: no active editor.');
      vscode.window.showWarningMessage('No active Editor!');
      return;
    }

    // check markdown mode (or book manifest when triggered manually)
    const mode = editor.document.languageId;
    if (mode != 'markdown') {
      const activePath = editor.document.uri.scheme === 'file' ? editor.document.uri.fsPath : '';
      if (!isOnSave && activePath && (MANIFEST_FILENAMES as readonly string[]).includes(path.basename(activePath))) {
        await exportBookProject('book', activePath, option_type);
        return;
      }
      logger.logWarn('Export aborted: active document is not markdown (languageId=' + mode + ').');
      vscode.window.showWarningMessage('It is not a markdown mode!');
      return;
    }

    const uri = editor.document.uri;
    const mdfilename = uri.fsPath;
    const ext = path.extname(mdfilename);
    if (!utils.isExistsPath(mdfilename)) {
      if (editor.document.isUntitled) {
        logger.logWarn('Export aborted: document is untitled (unsaved).');
        vscode.window.showWarningMessage('Please save the file!');
        return;
      }
      logger.logWarn('Export aborted: cannot resolve a local file path for ' + uri.toString());
      vscode.window.showWarningMessage(
        'Cannot determine the file path. Virtual or remote workspaces (e.g. Azure DevOps) are not supported. Save the file to a local folder.'
      );
      return;
    }

    const types_format = ['html', 'pdf', 'png', 'jpeg'];
    let filename = '';
    const types = utils.resolveExportTypes(option_type, vscode.workspace.getConfiguration('markdown-pdf')['type']);
    if (types === null) {
      reportError({ operation: 'Unsupported output format. Supported: html, pdf, png, jpeg.', where: 'markdownPdf()', context: 'type guard #1 (resolveExportTypes returned null)' });
      return;
    }

    // convert and export markdown to pdf, html, png, jpeg
    if (types && Array.isArray(types) && types.length > 0) {
      const sanitizeMode = (vscode.workspace.getConfiguration('markdown-pdf')['sanitize'] || 'gfm') as utils.SanitizeMode;
      let sanitizeReport: utils.SanitizeReport = { removedElements: [], strippedAttributes: [] };
      const env = collectEnvironment();
      const homeDir = os.homedir();
      const text = editor.document.getText();
      const matterParts = utils.parseFrontMatter(text);
      const resolvedConfig = utils.resolveDocumentConfig(
        readWorkspaceExportSettings(uri, path.basename(mdfilename)),
        matterParts.data,
      );

      for (let i = 0; i < types.length; i++) {
        const type = types[i];
        if (types_format.indexOf(type) >= 0) {
          filename = mdfilename.replace(ext, '.' + type);
          const ctx: diagnostics.ConvertContext = {
            sourceFile: mdfilename,
            outputType: type,
            executablePath: vscode.workspace.getConfiguration('markdown-pdf')['executablePath'] || '',
            autoDownload: getAutoDownload(),
            outputDirectory: vscode.workspace.getConfiguration('markdown-pdf')['outputDirectory'] || '',
            sanitize: sanitizeMode,
          };
          logger.logInfo(diagnostics.buildStartDiagnostics(env, ctx, homeDir));
          const singleAcademic = resolveAcademicSettings(uri, matterParts.data);
          const converted = convertMarkdownToHtml(mdfilename, type, matterParts, ctx, homeDir, {
            config: singleAcademic.config,
            footnotes: singleAcademic.footnotes,
            footnoteMode: resolvedConfig.layoutEngine === 'paged' ? 'paged' : 'endnote',
            citationManager: singleAcademic.bibliography.length > 0
              ? CitationManager.create({
                  bibFiles: singleAcademic.bibliography,
                  style: singleAcademic.csl,
                  baseDir: path.dirname(mdfilename),
                  onMissingKey: (key) => logger.logWarn('Missing citation key: @' + key),
                })
              : undefined,
            citedKeys: new Set<string>(),
          });
          if (!converted) {
            // convertMarkdownToHtml already logged the failure and showed an error toast.
            // Skip this type instead of exporting a file with garbage content: makeHtml()
            // would wrap an undefined body into the template (rendering the literal string
            // "undefined"), which is not undefined and would slip past exportPdf()'s guard.
            continue;
          }
          // Report is identical across export types (same source + mode); keep the latest.
          sanitizeReport = converted.report;
          const html = makeHtml(converted.html, uri, resolvedConfig, ctx, homeDir);
          if (html === undefined) {
            // makeHtml already logged the failure and showed an error toast. Skip this type.
            continue;
          }
          await exportPdf(html, filename, type, uri, ctx, homeDir, resolvedConfig);
        } else {
          reportError({ operation: 'Unsupported output format. Supported: html, pdf, png, jpeg.', where: 'markdownPdf()', context: 'type guard #2 (unexpected type "' + type + '")' });
          return;
        }
      }
      // One notification per invocation, after all export types are processed.
      notifySanitize(sanitizeReport, sanitizeMode, isOnSave);
    } else {
      reportError({ operation: 'Unsupported output format. Supported: html, pdf, png, jpeg.', where: 'markdownPdf()', context: 'type guard #3 (empty types)' });
      return;
    }
  } catch (error) {
    reportError({ operation: EXPORT_FAILED_MSG, where: 'markdownPdf()', error });
  }
}

function markdownPdfOnSave(): void {
  try {
    const editor = vscode.window.activeTextEditor;
    const mode = editor!.document.languageId;
    if (mode != 'markdown') {
      return;
    }
    if (!isMarkdownPdfOnSaveExclude()) {
      markdownPdf('settings', true);
    }
  } catch (error) {
    reportError({ operation: EXPORT_FAILED_MSG, where: 'markdownPdfOnSave()', error });
  }
}

function isMarkdownPdfOnSaveExclude(): boolean | undefined {
  try {
    const editor = vscode.window.activeTextEditor;
    const filename = path.basename(editor!.document.fileName);
    const patterns = vscode.workspace.getConfiguration('markdown-pdf')['convertOnSaveExclude'] || '';
    return utils.isExcludeFile(filename, patterns);
  } catch (error) {
    reportError({ operation: GENERIC_ERROR_MSG, where: 'isMarkdownPdfOnSaveExclude()', error });
  }
}

function getFrontMatterBoolean(data: Record<string, unknown>, key: string): boolean | null | undefined {
  const value = data[key];
  return typeof value === 'boolean' || value === null ? value : undefined;
}

function getFrontMatterString(data: Record<string, unknown>, key: string): string | undefined {
  const value = data[key];
  return typeof value === 'string' ? value : undefined;
}

function getFrontMatterRecord(data: Record<string, unknown>, key: string): Record<string, unknown> | undefined {
  const value = data[key];
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

/*
 * convert markdown to html (markdown-it)
 */
// ctx/homeDir are used only in the catch block(s) to add diagnostic context to error logs.
function convertMarkdownToHtml(
  filename: string,
  type: string,
  matterParts: { data: Record<string, unknown>; content: string },
  ctx: diagnostics.ConvertContext,
  homeDir: string,
  academicRuntime?: AcademicRuntimeContext
): { html: string; report: utils.SanitizeReport } | undefined {
  let statusbarmessage: vscode.Disposable | undefined;

  try {
    try {
      statusbarmessage = vscode.window.setStatusBarMessage('$(markdown) Converting (convertMarkdownToHtml) ...');
      const breaks = utils.setBooleanValue(
        getFrontMatterBoolean(matterParts.data, 'breaks'),
        vscode.workspace.getConfiguration('markdown-pdf')['breaks'],
      );
      const md = markdownIt(utils.buildMarkdownItOptions({
        breaks: breaks,
        hljs: hljs,
        escapeHtml: markdownIt().utils.escapeHtml,
      }) as markdownIt.MarkdownItOptions);

      // convert the img src of the markdown
      const defaultRender = md.renderer.rules.image;
      md.renderer.rules.image = function (tokens, idx, options, env, self) {
        const token = tokens[idx];
        const href = String(token.attrs![token.attrIndex('src')][1]);
        const transformedHref = utils.transformImageHref(href, type, filename);
        token.attrs![token.attrIndex('src')][1] = transformedHref;
        return defaultRender!(tokens, idx, options, env, self);
      };

      const sanitizeMode = (vscode.workspace.getConfiguration('markdown-pdf')['sanitize'] || 'gfm') as utils.SanitizeMode;
      const sanitizeReport: utils.SanitizeReport = { removedElements: [], strippedAttributes: [] };
      installSanitizeRules(
        md,
        sanitizeMode,
        sanitizeReport,
        type !== 'html' ? function (h: string) { return utils.transformHtmlBlock(h, filename); } : undefined,
      );

      // checkbox
      md.use(markdownItCheckbox);

      // emoji
      const emoji_f = utils.setBooleanValue(
        getFrontMatterBoolean(matterParts.data, 'emoji'),
        vscode.workspace.getConfiguration('markdown-pdf')['emoji'],
      );
      if (emoji_f) {
        const emojies_defs = JSON.parse(utils.readFile(path.join(EXTENSION_ROOT, 'data', 'emoji.json')) as string);
        const emojiOptions = {
          defs: emojies_defs
        };
        md.use(markdownItEmojiFull, emojiOptions);
        md.renderer.rules.emoji = function (token, idx) {
          const emoji = token[idx].markup;
          const emojipath = path.join(EXTENSION_ROOT, 'node_modules', 'emoji-images', 'pngs', emoji + '.png');
          const emojidata = utils.readFile(emojipath, null).toString('base64');
          return utils.buildEmojiTag(emoji, emojidata);
        };
      }

      // toc via the local named-headers plugin
      const tocOptions = {
        slugify: utils.Slug
      };
      md.use(markdownItNamedHeaders, tocOptions);

      // Academic footnotes, cross-references, generated lists, and citations
      const resolvedAcademic: AcademicRuntimeContext = academicRuntime ?? (() => {
        const res = resolveAcademicSettings(vscode.Uri.file(filename), matterParts.data);
        const manager = res.bibliography.length > 0
          ? CitationManager.create({
              bibFiles: res.bibliography,
              style: res.csl,
              baseDir: path.dirname(filename),
              onMissingKey: (key) => logger.logWarn('Missing citation key: @' + key),
            })
          : undefined;
        return {
          config: res.config,
          footnotes: res.footnotes,
          citationManager: manager,
          citedKeys: new Set<string>(),
        };
      })();

      if (resolvedAcademic.footnotes) {
        md.use(markdownItFootnotes, { mode: resolvedAcademic.footnoteMode ?? 'endnote' });
      }
      md.use(markdownItCrossref, {
        index: resolvedAcademic.index,
        config: resolvedAcademic.config,
        chapterIndex: resolvedAcademic.chapterIndex ?? 1,
        onUnresolvedRef: (id) => logger.logWarn('Unresolved cross-reference: @' + id),
      });
      md.use(markdownItLists, { index: resolvedAcademic.index });
      if (resolvedAcademic.citationManager) {
        md.use(markdownItCitations, {
          manager: resolvedAcademic.citationManager,
          citedKeys: resolvedAcademic.citedKeys,
          autoAppendBibliography: !resolvedAcademic.index,
        });
      }

      // markdown-it-container
      // https://github.com/markdown-it/markdown-it-container
      md.use(markdownItContainer, '', utils.buildContainerRenderer());

      // PlantUML
      // https://github.com/gmunguia/markdown-it-plantuml
      const plantumlOptions = utils.buildPlantumlOptions({
        frontmatterOpenMarker: getFrontMatterString(matterParts.data, 'plantumlOpenMarker'),
        frontmatterCloseMarker: getFrontMatterString(matterParts.data, 'plantumlCloseMarker'),
        settingsOpenMarker: vscode.workspace.getConfiguration('markdown-pdf')['plantumlOpenMarker'] || '',
        settingsCloseMarker: vscode.workspace.getConfiguration('markdown-pdf')['plantumlCloseMarker'] || '',
        server: vscode.workspace.getConfiguration('markdown-pdf')['plantumlServer'] || ''
      });
      md.use(markdownItPlantuml, plantumlOptions);

      // Math rendering via KaTeX
      // https://github.com/microsoft/vscode-markdown-it-katex (same plugin as VS Code's built-in Markdown Math)
      const mathFrontmatter = getFrontMatterRecord(matterParts.data, 'math') || {};
      const mathFrontmatterKatex = getFrontMatterRecord(mathFrontmatter, 'katex') || {};
      const mathSettings = vscode.workspace.getConfiguration('markdown-pdf').get<{ enabled?: boolean; katex?: { macros?: Record<string, string> } }>('math') || {};
      const mathEnabled = utils.setBooleanValue(
        typeof mathFrontmatter['enabled'] === 'boolean' ? (mathFrontmatter['enabled'] as boolean) : undefined,
        mathSettings.enabled,
      ) ?? true;
      const mathMacrosFrontmatter = getFrontMatterRecord(mathFrontmatterKatex, 'macros');
      const mathMacrosSettings = (mathSettings.katex && mathSettings.katex.macros) || {};
      const mathMacros: Record<string, string> = {};
      for (const [k, v] of Object.entries(mathMacrosSettings)) {
        if (typeof v === 'string') { mathMacros[k] = v; }
      }
      if (mathMacrosFrontmatter) {
        for (const [k, v] of Object.entries(mathMacrosFrontmatter)) {
          if (typeof v === 'string') { mathMacros[k] = v; }
        }
      }
      if (mathEnabled) {
        md.use(markdownItKatex, { enableBareBlocks: true, enableMathBlockInHtml: false });
        md.use(mathBracketsPlugin);
        // Route delimiter-path math tokens through renderMath(). Inline \[...\]
        // tokens carry markup '\\[' and must render as display math; all other
        // math_inline tokens render inline.
        md.renderer.rules.math_inline = function (tokens, idx) {
          const token = tokens[idx];
          const displayMode = token.markup === '\\[';
          return renderMath(token.content, displayMode, { macros: mathMacros });
        };
        md.renderer.rules.math_block = function (tokens, idx) {
          return renderMath(tokens[idx].content, true, { macros: mathMacros });
        };
        md.use(mathFencePlugin, { macros: mathMacros });
      }

      // ```plantuml fenced code blocks render as PlantUML diagrams alongside the
      // @startuml/@enduml block syntax handled by markdown-it-plantuml above.
      const defaultFenceRenderer = md.renderer.rules.fence;
      md.renderer.rules.fence = function (tokens, idx, options, env, self) {
        const token = tokens[idx];
        if (token.info.trim().toLowerCase() === 'plantuml') {
          return utils.buildPlantumlImgTag(token.content, plantumlOptions.server);
        }
        if (defaultFenceRenderer) {
          return defaultFenceRenderer(tokens, idx, options, env, self);
        }
        return self.renderToken(tokens, idx, options);
      };

      // Include markdown fragment files with :[alt-text](relative-path-to-file.md) syntax
      // https://talk.commonmark.org/t/transclusion-or-including-sub-documents-for-reuse/270/13
      if (vscode.workspace.getConfiguration('markdown-pdf')['markdown-it-include']['enable']) {
        md.use(markdownItInclude, {
          root: path.dirname(filename),
          throwError: false
        });
      }

      statusbarmessage.dispose();
      const html = md.render(matterParts.content);

      // Show warning for missing include files
      const includeErrorRe = /INCLUDE ERROR: (.+?)(?=<\/h1>|<\/p>|\n)/g;
      let match;
      while ((match = includeErrorRe.exec(html)) !== null) {
        vscode.window.showWarningMessage(match[1]);
      }

      return { html: html, report: sanitizeReport };

    } catch (error) {
      if (statusbarmessage) {
        statusbarmessage.dispose();
      }
      reportError({ operation: 'Failed to convert Markdown to HTML.', where: 'convertMarkdownToHtml()', error, context: diagnostics.buildContextSummary(ctx, homeDir), classify: true });
    }
  } catch (error) {
    if (statusbarmessage) {
      statusbarmessage.dispose();
    }
    reportError({ operation: 'Failed to convert Markdown to HTML.', where: 'convertMarkdownToHtml()', error, context: diagnostics.buildContextSummary(ctx, homeDir), classify: true });
  }
}

/*
 * make html
 */
// ctx/homeDir are used only in the catch block(s) to add diagnostic context to error logs.
function makeHtml(
  data: string | undefined,
  uri: vscode.Uri,
  resolvedConfig: utils.ResolvedDocumentConfig,
  ctx: diagnostics.ConvertContext,
  homeDir: string
): string | undefined {
  try {
    // read styles
    let style = '';
    style += readStyles(uri, data, resolvedConfig);

    // read template
    const filename = path.join(EXTENSION_ROOT, 'template', 'template.html');
    const template = utils.readFile(filename);

    const pagedPolyfillUrl = resolvedConfig.layoutEngine === 'paged'
      ? vscode.Uri.file(path.join(EXTENSION_ROOT, 'node_modules', 'pagedjs', 'dist', 'paged.polyfill.js')).toString()
      : undefined;

    // read mermaid javascripts
    // compile template
    const view = utils.buildHtmlViewData({
      content: data as string,
      title: resolvedConfig.title,
      author: resolvedConfig.author,
      style: style,
      mermaidServer: vscode.workspace.getConfiguration('markdown-pdf')['mermaidServer'] || '',
      pagedPolyfillUrl,
    });
    return utils.renderTemplate(template as string, view);
  } catch (error) {
    reportError({ operation: 'Failed to build the HTML document.', where: 'makeHtml()', error, context: diagnostics.buildContextSummary(ctx, homeDir), classify: true });
  }
}

/*
 * export a html to a html file
 */
function exportHtml(data: string, filename: string): void {
  try {
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.writeFileSync(filename, data, 'utf-8');
  } catch (error) {
    reportError({ operation: 'Failed to write the HTML file.', where: 'exportHtml()', error, classify: true });
  }
}

/*
 * export a html to a pdf file (html-pdf)
 */
function exportPdf(
  data: string | undefined,
  filename: string,
  type: string,
  uri: vscode.Uri,
  ctx: diagnostics.ConvertContext,
  homeDir: string,
  resolvedConfig: utils.ResolvedDocumentConfig
): Thenable<void> {
  if (data === undefined) {
    // The HTML pipeline failed upstream (already logged + toasted). Callers skip on
    // undefined too; this is a defensive backstop so exportPdf can never write a file
    // with undefined/garbage content.
    return Promise.resolve();
  }
  const StatusbarMessageTimeout = vscode.workspace.getConfiguration('markdown-pdf')['StatusbarMessageTimeout'];
  vscode.window.setStatusBarMessage('');
  const exportFilename = getOutputDir(filename, uri);

  if (!exportFilename) {
    return Promise.resolve();  // getOutputDir already showed an error toast
  }
  try {
    fs.mkdirSync(path.dirname(exportFilename), { recursive: true });
  } catch (error) {
    reportError({ operation: 'Failed to create the output directory.', where: 'exportPdf()', error, classify: true });
    return Promise.resolve();
  }
  ctx.outputPath = exportFilename;
  logger.logInfo('Output: ' + diagnostics.maskHomePath(exportFilename, homeDir));

  return vscode.window.withProgress({
    location: vscode.ProgressLocation.Notification,
    title: '[Markdown PDF]: Exporting (' + type + ') ...'
    }, async () => {
      let tmpfilename: string | undefined;
      let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;

      try {
        // export html
        if (type == 'html') {
          exportHtml(data, exportFilename as string);
          vscode.window.setStatusBarMessage('$(markdown) ' + exportFilename, StatusbarMessageTimeout);
          return;
        }

        // create temporary file
        tmpfilename = utils.generateTmpHtmlFilename(filename);
        exportHtml(data, tmpfilename);
        const cacheDir = getExtensionCacheDir();
        const userExecPath = vscode.workspace.getConfiguration('markdown-pdf')['executablePath'] || '';
        const resolution = await chromiumResolver.resolveChromiumPath(userExecPath, cacheDir, {
          autoDownload: getAutoDownload()
        });
        if (!resolution.ok) {
          switch (resolution.reason) {
            case 'autodownload-disabled':
              reportError({
                operation: AUTO_DOWNLOAD_DISABLED_MSG,
                where: 'exportPdf()',
                action: { kind: 'settings', query: '@id:markdown-pdf.chromium.autoDownload', label: 'Open Settings' },
              });
              break;
            case 'network':
              reportError({
                operation: 'Could not download Chromium (network error). '
                  + 'If you are behind a proxy, set http.proxy and restart VS Code.',
                where: 'exportPdf()',
                action: { kind: 'settings', query: '@id:http.proxy', label: 'Open Settings' },
              });
              break;
            case 'download-failed':
              reportError({
                operation: 'Could not obtain Chromium. See the setup guide.',
                where: 'exportPdf()',
                action: { kind: 'url', url: 'https://github.com/yzane/vscode-markdown-pdf#chromium', label: 'Learn More' },
              });
              break;
          }
          return;
        }
        const launchOptions = {
          executablePath: resolution.path,
          args: ['--lang=' + vscode.env.language, '--no-sandbox', '--disable-setuid-sandbox', '--allow-file-access-from-files']
          // Setting Up Chrome Linux Sandbox
          // https://github.com/puppeteer/puppeteer/blob/master/docs/troubleshooting.md#setting-up-chrome-linux-sandbox
        };
        ctx.resolvedChromiumPath = resolution.path;
        ctx.chromiumSource = resolution.source;
        logger.logInfo('Chromium: ' + diagnostics.maskHomePath(resolution.path, homeDir) + ' (source: ' + resolution.source + ')');
        browser = await puppeteer.launch(launchOptions);
        const page = await browser.newPage();
        // PDF/image rendering is headless with no user to answer JS dialogs; auto-dismiss
        // them so a script calling alert/confirm/prompt/beforeunload cannot hang the export.
        page.on('dialog', async function (dialog) {
          const info = '(' + dialog.type() + '): ' + dialog.message();
          try {
            await dialog.dismiss();
            logger.logWarn('Dismissed a blocking dialog during rendering ' + info);
          } catch (error) {
            // dismiss() can reject if the dialog was already handled or the page closed;
            // swallow it (logged) so the handler never produces an unhandled rejection.
            logger.logWarn('Failed to dismiss a blocking dialog during rendering ' + info + ' - ' + (error instanceof Error ? error.message : String(error)));
          }
        });
        await page.setDefaultTimeout(0);
        await page.goto(vscode.Uri.file(tmpfilename).toString(), { waitUntil: 'networkidle0' });

        if (resolvedConfig.layoutEngine === 'paged' && type == 'pdf') {
          await page.evaluate(async () => {
            if (document.fonts && document.fonts.ready) {
              await document.fonts.ready;
            }
            const win = window as unknown as {
              mermaid?: { run?: () => Promise<void> };
              PagedPolyfill?: { preview: () => Promise<unknown> };
            };
            if (document.querySelector('.mermaid') && win.mermaid && typeof win.mermaid.run === 'function') {
              await win.mermaid.run();
            }
            if (win.PagedPolyfill && typeof win.PagedPolyfill.preview === 'function') {
              await win.PagedPolyfill.preview();
            }
          });
        }

        // generate pdf
        // https://github.com/GoogleChrome/puppeteer/blob/master/docs/api.md#pagepdfoptions
        if (type == 'pdf') {
          const pdfConfig = {
            path: exportFilename as string,
            width: resolvedConfig.width,
            height: resolvedConfig.height,
            format: resolvedConfig.format,
            orientation: resolvedConfig.orientation,
            scale: vscode.workspace.getConfiguration('markdown-pdf', uri)['scale'],
            displayHeaderFooter: resolvedConfig.displayHeaderFooter,
            headerTemplate: resolvedConfig.headerTemplate,
            footerTemplate: resolvedConfig.footerTemplate,
            printBackground: vscode.workspace.getConfiguration('markdown-pdf', uri)['printBackground'],
            pageRanges: vscode.workspace.getConfiguration('markdown-pdf', uri)['pageRanges'] || '',
            margin: resolvedConfig.margin,
            outline: resolvedConfig.outline,
            preferCSSPageSize: resolvedConfig.layoutEngine === 'paged',
          };
          const pdfOptions = utils.buildPdfOptions(pdfConfig);
          await page.pdf(pdfOptions);
        }

        // generate png and jpeg
        // https://github.com/GoogleChrome/puppeteer/blob/master/docs/api.md#pagescreenshotoptions
        if (type == 'png' || type == 'jpeg') {
          const imageOptions = utils.buildImageOptions({
            path: exportFilename as string,
            type: type,
            quality: vscode.workspace.getConfiguration('markdown-pdf')['quality'] || 100,
            clip: {
              x: vscode.workspace.getConfiguration('markdown-pdf')['clip']['x'] || null,
              y: vscode.workspace.getConfiguration('markdown-pdf')['clip']['y'] || null,
              width: vscode.workspace.getConfiguration('markdown-pdf')['clip']['width'] || null,
              height: vscode.workspace.getConfiguration('markdown-pdf')['clip']['height'] || null,
            },
            omitBackground: vscode.workspace.getConfiguration('markdown-pdf')['omitBackground'],
          });
          await page.screenshot(imageOptions);
        }

        vscode.window.setStatusBarMessage('$(markdown) ' + exportFilename, StatusbarMessageTimeout);
      } catch (error) {
        reportError({ operation: 'Failed to export ' + type + '.', where: 'exportPdf()', error, context: diagnostics.buildContextSummary(ctx, homeDir), classify: true });
      } finally {
        if (browser) {
          try {
            const closeResult = await utils.awaitWithTimeout(browser.close(), CLOSE_BROWSER_TIMEOUT_MS);
            if (closeResult.timedOut) {
              logger.logWarn('Timed out while closing Chromium after export; continuing so the progress notification can finish.');
            }
          } catch (error) {
            logger.logWarn('Failed to close Chromium after export: ' + logger.formatError(error));
          }
        }

        const debug = vscode.workspace.getConfiguration('markdown-pdf')['debug'] || false;
        if (!debug && tmpfilename && utils.isExistsPath(tmpfilename)) {
          try {
            deleteFile(tmpfilename);
          } catch (error) {
            logger.logWarn('Failed to delete temporary HTML after export: ' + logger.formatError(error));
          }
        }
      }
    } // async
  ); // vscode.window.withProgress
}

function deleteFile(filePath: string): void {
  fs.rmSync(filePath, { recursive: true, force: true });
}

function getOutputDir(filename: string, resource: vscode.Uri | undefined): string | undefined {
  try {
    if (resource === undefined) {
      return filename;
    }
    const outputDirectory = vscode.workspace.getConfiguration('markdown-pdf')['outputDirectory'] || '';
    const outputDirectoryRelativePathFile = vscode.workspace.getConfiguration('markdown-pdf')['outputDirectoryRelativePathFile'];
    const root = vscode.workspace.getWorkspaceFolder(resource);
    const result = utils.resolveOutputDir(
      filename,
      outputDirectory,
      outputDirectoryRelativePathFile,
      resource.fsPath,
      root ? root.uri.fsPath : undefined
    );

    if (result === null) {
      reportError({
        operation: 'The output directory does not exist: ' + outputDirectory,
        where: 'getOutputDir()',
        action: { kind: 'settings', query: '@id:markdown-pdf.outputDirectory', label: 'Open Settings' },
      });
      return;
    }

    if (outputDirectory.indexOf('~') === 0) {
      mkdir(outputDirectory.replace(/^~/, os.homedir()));
    } else if (outputDirectory.length > 0 && !path.isAbsolute(outputDirectory)) {
      mkdir(path.dirname(result));
    }

    return result;
  } catch (error) {
    reportError({ operation: EXPORT_FAILED_MSG, where: 'getOutputDir()', error });
  }
}

function mkdir(dirPath: string): void {
  fs.mkdirSync(dirPath, { recursive: true });
}

function readStyles(
  uri: vscode.Uri,
  htmlBody: string | undefined,
  resolvedConfig: utils.ResolvedDocumentConfig
): string | undefined {
  try {
    const includeDefaultStyles = vscode.workspace.getConfiguration('markdown-pdf')['includeDefaultStyles'];
    const highlightStyle = vscode.workspace.getConfiguration('markdown-pdf')['highlightStyle'] || '';
    const highlight = vscode.workspace.getConfiguration('markdown-pdf')['highlight'];
    const markdownStyles = vscode.workspace.getConfiguration('markdown')['styles'] || [];
    const markdownPdfStyles = resolvedConfig.styles;

    let style = utils.buildStyleTags({
      includeDefaultStyles: includeDefaultStyles,
      highlight: highlight,
      highlightStyle: highlightStyle,
      markdownStyles: markdownStyles,
      markdownPdfStyles: markdownPdfStyles,
      baseDir: EXTENSION_ROOT,
      layoutEngine: resolvedConfig.layoutEngine,
      layoutPreset: resolvedConfig.layoutPreset,
      pagedPageCss: resolvedConfig.layoutEngine === 'paged' ? utils.buildPagedPageCss(resolvedConfig) : undefined,
      onMissingHighlightStyle: function (requestedStyle: string, resolvedStyle: string) {
        vscode.window.showWarningMessage(
          'The configured markdown-pdf.highlightStyle "' + requestedStyle +
          '" is no longer supported. Falling back to "' + resolvedStyle +
          '". See https://github.com/yzane/vscode-markdown-pdf#markdown-pdfhighlightstyle for available styles.'
        );
      },
      resolveHrefFn: function (href: string) {
        return fixHref(uri, href) || '';
      },
    }) || '';

    // Inline KaTeX CSS with data: URI fonts only when the body actually
    // contains KaTeX output. This keeps unrelated documents small and avoids
    // regenerating every existing snapshot just because math support shipped.
    if (htmlBody && htmlBody.includes('class="katex')) {
      style += utils.buildKatexStyleTag(EXTENSION_ROOT);
    }

    return style;
  } catch (error) {
    reportError({ operation: EXPORT_FAILED_MSG, where: 'readStyles()', error });
  }
}

/*
 * vscode/extensions/markdown-language-features/src/features/previewContentProvider.ts fixHref()
 * https://github.com/Microsoft/vscode/blob/0c47c04e85bc604288a288422f0a7db69302a323/extensions/markdown-language-features/src/features/previewContentProvider.ts#L95
 *
 * Extension Authoring: Adopting Multi Root Workspace APIs - Microsoft/vscode Wiki
 * https://github.com/Microsoft/vscode/wiki/Extension-Authoring:-Adopting-Multi-Root-Workspace-APIs
 */
function fixHref(resource: vscode.Uri, href: string): string | undefined {
  try {
    if (!href) {
      return href;
    }

    // Use href if it is already an URL
    const hrefUri = vscode.Uri.parse(href);
    if (['http', 'https'].indexOf(hrefUri.scheme) >= 0) {
      return hrefUri.toString();
    }

    const stylesRelativePathFile = vscode.workspace.getConfiguration('markdown-pdf')['stylesRelativePathFile'];
    const root = vscode.workspace.getWorkspaceFolder(resource);
    return utils.resolveHref(href, resource.fsPath, stylesRelativePathFile, root ? root.uri.fsPath : undefined) ?? undefined;
  } catch (error) {
    reportError({ operation: EXPORT_FAILED_MSG, where: 'fixHref()', error });
  }
}

function checkPuppeteerBinary(): boolean | undefined {
  try {
    const executablePath = vscode.workspace.getConfiguration('markdown-pdf')['executablePath'] || '';
    if (chromiumResolver.findChromiumFromUserSetting(executablePath)) {
      INSTALL_CHECK = true;
      return true;
    }

    if (chromiumResolver.findChromiumFromSystem()) {
      return true;
    }

    if (extensionContext) {
      const cacheDir = getExtensionCacheDir();
      if (!cacheDir) {
        return false;
      }
      return chromiumResolver.hasAnyCachedChromiumSync(cacheDir);
    }

    return false;
  } catch (error) {
    reportError({ operation: GENERIC_ERROR_MSG, where: 'checkPuppeteerBinary()', error });
  }
}

/*
 * puppeteer install.js
 * https://github.com/GoogleChrome/puppeteer/blob/master/install.js
 */
async function installChromium(): Promise<void> {
  let statusbarmessage: vscode.Disposable | undefined;
  try {
    if (!getAutoDownload()) {
      // autoDownload disabled: defer error to actual export attempt.
      return;
    }

    vscode.window.showInformationMessage('[Markdown PDF] Installing Chromium ...');
    statusbarmessage = vscode.window.setStatusBarMessage('$(markdown) Installing Chromium ...');

    setProxy();

    const StatusbarMessageTimeout = vscode.workspace.getConfiguration('markdown-pdf')['StatusbarMessageTimeout'];
    const cacheDir = getExtensionCacheDir();
    if (!cacheDir) {
      throw new Error('Extension storage path is unavailable.');
    }

    const resolution = await chromiumResolver.resolveChromiumPath('', cacheDir, {
      autoDownload: true,
      onProgress: onProgress
    });

    if (resolution.ok) {
      INSTALL_CHECK = true;
      statusbarmessage.dispose();
      vscode.window.setStatusBarMessage('$(markdown) Chromium installation succeeded!', StatusbarMessageTimeout);
      vscode.window.showInformationMessage('[Markdown PDF] Chromium installation succeeded.');
    } else {
      throw new Error('resolveChromiumPath returned null');
    }
  } catch (error) {
    try {
      if (statusbarmessage) {
        statusbarmessage.dispose();
      }
    } catch (disposeError) {
    }
    const StatusbarMessageTimeout = vscode.workspace.getConfiguration('markdown-pdf')['StatusbarMessageTimeout'];
    vscode.window.setStatusBarMessage('$(markdown) ERROR: Failed to download Chromium!', StatusbarMessageTimeout);
    reportError({
      operation: 'Failed to download Chromium! '
        + 'If you are behind a proxy, set the http.proxy option to settings.json and restart Visual Studio Code. '
        + 'See https://github.com/yzane/vscode-markdown-pdf#chromium',
      where: 'installChromium()',
      error,
    });
  }

  function onProgress(downloadedBytes: number, totalBytes: number): void {
    const StatusbarMessageTimeout = vscode.workspace.getConfiguration('markdown-pdf')['StatusbarMessageTimeout'];
    if (totalBytes > 0) {
      const progress = Math.floor(downloadedBytes / totalBytes * 100);
      vscode.window.setStatusBarMessage('$(markdown) Installing Chromium ' + progress + '%', StatusbarMessageTimeout);
      return;
    }
    vscode.window.setStatusBarMessage('$(markdown) Installing Chromium ...', StatusbarMessageTimeout);
  }
}

// Action label that reveals the diagnostics log; selecting it shows the output channel.
const SHOW_DETAILS_ACTION = 'Show Details';

// Shared toast text for failures that are not individually actionable. Wording is
// split so it fits the situation: export attempts say a file was not produced;
// other internal failures stay generic.
const EXPORT_FAILED_MSG = 'Markdown PDF: export failed. The file was not generated.';
const GENERIC_ERROR_MSG = 'Markdown PDF: an unexpected error occurred.';
const AUTO_DOWNLOAD_DISABLED_MSG =
  'Chromium not found. Automatic download is disabled (markdown-pdf.chromium.autoDownload = false). ' +
  'Install Google Chrome / Chromium / Microsoft Edge, set markdown-pdf.executablePath, ' +
  'or enable markdown-pdf.chromium.autoDownload. See https://github.com/yzane/vscode-markdown-pdf#chromium';

interface ErrorReport {
  operation: string;                    // toast text (human-readable "what failed")
  where?: string;                       // internal function name, log only (e.g. 'exportPdf()')
  error?: unknown;                      // log only: message + stack via formatError
  context?: string;                     // log only: buildContextSummary(ctx, homeDir)
  classify?: boolean;                   // when true, derive a hint + action from error
  action?: diagnostics.ErrorActionSpec; // explicit action (takes precedence over classified)
}

// Perform an error toast's action button. vscode-only; kept out of diagnostics.ts.
function runErrorAction(action: diagnostics.ErrorActionSpec): void {
  if (action.kind === 'settings') {
    vscode.commands.executeCommand('workbench.action.openSettings', action.query);
  } else {
    vscode.env.openExternal(vscode.Uri.parse(action.url));
  }
}

// Present an error: a human-readable toast (operation + optional hint) plus a
// "Show Details" button that reveals the full log (function name, context, hint,
// message, stack) for issue reports. The raw error message is never shown in the
// toast -- only in the log.
function reportError(r: ErrorReport): void {
  const classified = r.classify && r.error !== undefined ? diagnostics.classifyError(r.error) : undefined;
  const hint = classified?.hint;
  const action = r.action ?? classified?.action;

  // Log first so detail is in the channel by the time the user clicks "Show Details".
  // operation is the human-readable summary shown in the toast; log it too so a
  // "Show Details" paste is meaningful even for error-free reports (Tier C / resolver reasons),
  // where there is otherwise only the function name in the channel.
  logger.logError(r.operation);
  if (r.where) {
    logger.logError(r.where);
  }
  if (r.context) {
    logger.logError(r.context);
  }
  if (hint) {
    logger.logError('Hint: ' + hint);
  }
  if (r.error !== undefined) {
    logger.logError(logger.formatError(r.error));
  }

  let toast = 'ERROR: ' + r.operation;
  if (hint) {
    toast += ' — ' + hint;
  }
  const buttons = action ? [action.label, SHOW_DETAILS_ACTION] : [SHOW_DETAILS_ACTION];
  vscode.window.showErrorMessage(toast, ...buttons).then(function (selection) {
    if (action && selection === action.label) {
      runErrorAction(action);
    } else if (selection === SHOW_DETAILS_ACTION) {
      logger.showLog();
    }
  });
}

function notifySanitize(report: utils.SanitizeReport, mode: utils.SanitizeMode, isOnSave: boolean): void {
  if (report.removedElements.length === 0 && report.strippedAttributes.length === 0) {
    return;
  }
  // Always record details to the output channel (manual and on-save).
  logger.logWarn(utils.buildSanitizeLogDetail(report, mode));
  // Toast only on explicit/manual export to avoid spamming on convertOnSave.
  if (!isOnSave) {
    vscode.window.showWarningMessage(utils.buildSanitizeSummary(report), SHOW_DETAILS_ACTION).then(function (selection) {
      if (selection === SHOW_DETAILS_ACTION) {
        logger.showLog();
      }
    });
  }
}

function setProxy(): void {
  const https_proxy = vscode.workspace.getConfiguration('http')['proxy'] || '';
  if (https_proxy) {
    process.env.HTTPS_PROXY = https_proxy;
    process.env.HTTP_PROXY = https_proxy;
  }
}

async function init(): Promise<void> {
  try {
    if (checkPuppeteerBinary()) {
      INSTALL_CHECK = true;
    } else {
      await installChromium();
    }
  } catch (error) {
    reportError({ operation: GENERIC_ERROR_MSG, where: 'init()', error });
  }
}
