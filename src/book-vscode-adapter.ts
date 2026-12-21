// VS Code adapter wiring BookWorkspaceIndex, Book Outline TreeView,
// IntelliSense providers, and live authoring diagnostics into the extension host.
import * as vscode from 'vscode';
import path from 'path';
import { discoverBookManifest } from './book-manifest';
import { BookWorkspaceIndex } from './book-workspace-index';
import { BookTreeNode, buildBookTreeNodes } from './book-tree-view';
import { queryCompletions, queryDefinition, queryHover } from './book-language-providers';
import { scanDocumentDiagnostics } from './book-diagnostics';

const DEBOUNCE_MS = 300;
const ACADEMIC_TRIGGER_RE = /\{#(?:fig|tbl|eq|sec):|bibliography\s*:|\\label\{eq:/;

export class BookAuthoringController implements vscode.Disposable {
  private readonly index = new BookWorkspaceIndex();
  private readonly diagnosticCollection = vscode.languages.createDiagnosticCollection('markdown-pdf-book');
  private readonly treeEmitter = new vscode.EventEmitter<BookTreeNode | undefined>();
  private readonly disposables: vscode.Disposable[] = [];
  private debounceTimer: NodeJS.Timeout | undefined;
  private isActive = false;

  readonly treeDataProvider: vscode.TreeDataProvider<BookTreeNode> = {
    onDidChangeTreeData: this.treeEmitter.event,
    getTreeItem: (element: BookTreeNode): vscode.TreeItem => {
      const hasChildren = Boolean(element.children && element.children.length > 0);
      const item = new vscode.TreeItem(
        element.label,
        hasChildren ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None,
      );
      item.id = element.id;
      item.description = element.description;
      item.tooltip = element.tooltip;
      item.contextValue = element.contextValue;
      if (element.filePath) {
        item.command = {
          command: 'vscode.open',
          title: 'Open Chapter',
          arguments: [vscode.Uri.file(element.filePath)],
        };
      }
      return item;
    },
    getChildren: (element?: BookTreeNode): BookTreeNode[] => {
      if (element) {
        return element.children ?? [];
      }
      return buildBookTreeNodes(this.index);
    },
  };

  constructor(context: vscode.ExtensionContext) {
    this.disposables.push(
      this.diagnosticCollection,
      this.treeEmitter,
      vscode.window.registerTreeDataProvider('markdownPdf.bookOutline', this.treeDataProvider),
      vscode.commands.registerCommand('extension.markdown-pdf.refreshBookOutline', () => {
        void this.refreshFromWorkspace();
      }),
      vscode.languages.registerCompletionItemProvider(
        { language: 'markdown', scheme: 'file' },
        {
          provideCompletionItems: (doc, pos) => {
            if (!this.isActive) {
              return [];
            }
            const offset = doc.offsetAt(pos);
            return queryCompletions(this.index, doc.getText(), offset).map((s) => {
              const item = new vscode.CompletionItem(
                s.label,
                vscode.CompletionItemKind.Reference,
              );
              item.detail = s.detail;
              if (s.documentation) {
                item.documentation = s.documentation;
              }
              return item;
            });
          },
        },
        '@',
        ':',
        '[',
      ),
      vscode.languages.registerHoverProvider(
        { language: 'markdown', scheme: 'file' },
        {
          provideHover: (doc, pos) => {
            if (!this.isActive) {
              return null;
            }
            const md = queryHover(this.index, doc.getText(), doc.offsetAt(pos));
            return md ? new vscode.Hover(new vscode.MarkdownString(md)) : null;
          },
        },
      ),
      vscode.languages.registerDefinitionProvider(
        { language: 'markdown', scheme: 'file' },
        {
          provideDefinition: (doc, pos) => {
            if (!this.isActive) {
              return null;
            }
            const target = queryDefinition(this.index, doc.getText(), doc.offsetAt(pos));
            if (!target) {
              return null;
            }
            return new vscode.Location(
              vscode.Uri.file(target.filePath),
              new vscode.Position(target.line, target.character),
            );
          },
        },
      ),
      vscode.workspace.onDidChangeTextDocument((event) => {
        if (event.document.languageId !== 'markdown' || event.document.uri.scheme !== 'file') {
          return;
        }
        this.scheduleIncrementalUpdate(event.document);
      }),
      vscode.workspace.onDidOpenTextDocument((doc) => {
        if (doc.languageId === 'markdown' && doc.uri.scheme === 'file') {
          void this.handleMarkdownDocument(doc);
        }
      }),
      vscode.workspace.onDidSaveTextDocument((doc) => {
        if (doc.languageId === 'markdown' && doc.uri.scheme === 'file') {
          void this.handleMarkdownDocument(doc);
        } else if (doc.uri.fsPath.endsWith('.bib')) {
          this.index.updateBibFile(doc.uri.fsPath, doc.getText());
          this.refreshAllOpenDiagnostics();
        }
      }),
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        if (!editor || editor.document.uri.scheme !== 'file') {
          return;
        }
        const wsFolder = vscode.workspace.getWorkspaceFolder(editor.document.uri);
        const found = discoverBookManifest(editor.document.uri.fsPath, wsFolder?.uri.fsPath);
        if (found && found !== this.index.manifest?.manifestPath) {
          this.activateWithManifest(found);
        }
      }),
    );

    const watcher = vscode.workspace.createFileSystemWatcher('**/{book.yaml,markdown-pdf.book.yaml,*.bib}');
    this.disposables.push(
      watcher,
      watcher.onDidCreate(() => void this.refreshFromWorkspace()),
      watcher.onDidChange(() => void this.refreshFromWorkspace()),
      watcher.onDidDelete(() => void this.refreshFromWorkspace()),
    );

    context.subscriptions.push(this);
    void this.refreshFromWorkspace();
  }

  private scheduleIncrementalUpdate(doc: vscode.TextDocument): void {
    if (!this.isActive && !ACADEMIC_TRIGGER_RE.test(doc.getText())) {
      return;
    }
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.isActive = true;
      this.index.updateFile(doc.uri.fsPath, doc.getText());
      this.treeEmitter.fire(undefined);
      this.updateDiagnosticsForDocument(doc);
    }, DEBOUNCE_MS);
  }

  private async handleMarkdownDocument(doc: vscode.TextDocument): Promise<void> {
    if (!this.isActive) {
      const wsFolder = vscode.workspace.getWorkspaceFolder(doc.uri);
      const manifest = discoverBookManifest(doc.uri.fsPath, wsFolder?.uri.fsPath);
      if (manifest) {
        this.activateWithManifest(manifest);
      } else if (ACADEMIC_TRIGGER_RE.test(doc.getText())) {
        this.isActive = true;
      } else {
        return;
      }
    }
    this.index.updateFile(doc.uri.fsPath, doc.getText());
    this.treeEmitter.fire(undefined);
    this.updateDiagnosticsForDocument(doc);
  }

  async refreshFromWorkspace(): Promise<void> {
    const activeDoc = vscode.window.activeTextEditor?.document;
    if (activeDoc && activeDoc.uri.scheme === 'file') {
      const wsFolder = vscode.workspace.getWorkspaceFolder(activeDoc.uri);
      const found = discoverBookManifest(activeDoc.uri.fsPath, wsFolder?.uri.fsPath);
      if (found) {
        this.activateWithManifest(found);
        return;
      }
    }

    const manifests = await vscode.workspace.findFiles('**/{markdown-pdf.book.yaml,book.yaml}', '**/node_modules/**', 1);
    if (manifests.length > 0) {
      this.activateWithManifest(manifests[0].fsPath);
      return;
    }

    await vscode.commands.executeCommand('setContext', 'markdownPdf.hasBookManifest', false);
    this.index.manifest = null;
    this.treeEmitter.fire(undefined);
  }

  private activateWithManifest(manifestPath: string): void {
    try {
      this.index.loadFromManifest(manifestPath);
      this.isActive = true;
      void vscode.commands.executeCommand('setContext', 'markdownPdf.hasBookManifest', true);
      this.treeEmitter.fire(undefined);
      this.refreshAllOpenDiagnostics();
    } catch {
      void vscode.commands.executeCommand('setContext', 'markdownPdf.hasBookManifest', false);
    }
  }

  private refreshAllOpenDiagnostics(): void {
    for (const doc of vscode.workspace.textDocuments) {
      if (doc.languageId === 'markdown' && doc.uri.scheme === 'file') {
        this.updateDiagnosticsForDocument(doc);
      }
    }
  }

  private updateDiagnosticsForDocument(doc: vscode.TextDocument): void {
    const enabled = vscode.workspace.getConfiguration('markdown-pdf.authoring', doc.uri).get<boolean>('diagnostics', true);
    if (!enabled || !this.isActive) {
      this.diagnosticCollection.delete(doc.uri);
      return;
    }

    const results = scanDocumentDiagnostics(doc.getText(), doc.uri.fsPath, this.index);
    const vsDiags = results.map((d) => {
      const range = new vscode.Range(d.startLine, d.startChar, d.endLine, d.endChar);
      const diag = new vscode.Diagnostic(range, d.message, vscode.DiagnosticSeverity.Warning);
      diag.source = 'Markdown PDF';
      diag.code = d.code;
      return diag;
    });
    this.diagnosticCollection.set(doc.uri, vsDiags);
  }

  getBookRoot(): string | undefined {
    return this.index.manifest?.bookRoot;
  }

  getActiveManifestPath(): string | undefined {
    return this.index.manifest?.manifestPath;
  }

  getActiveChapterPath(node?: BookTreeNode): string | undefined {
    return node?.filePath ? path.resolve(node.filePath) : undefined;
  }

  dispose(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
