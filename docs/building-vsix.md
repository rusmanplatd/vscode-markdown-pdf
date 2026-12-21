# Building a `.vsix` Package

This guide explains how to bundle `vscode-markdown-pdf` from source into a `.vsix` extension archive and install it locally in VS Code.

For the full Marketplace / Open VSX release workflow, see [`release-process.md`](release-process.md).

## Prerequisites

- **Node.js** and **npm**
- **`@vscode/vsce`** installed globally (`npm install -g @vscode/vsce`), or invoked via `npx @vscode/vsce`

## 1. Install Dependencies

```bash
npm ci
```

## 2. Verify TypeScript and Unit Tests (Recommended)

```bash
npm run check
npm run test:unit
```

## 3. Build and Package `.vsix`

Run the `package` script from [`package.json`](../package.json):

```bash
npm run package
```

This runs `npm run build` (bundling `src/extension.ts` into `dist/extension.js` via `esbuild`) followed by `vsce package`, outputting `markdown-pdf-<version>.vsix` in the repository root.

If `vsce` is not installed globally, build first and invoke `@vscode/vsce` with `npx`:

```bash
npm run build && npx @vscode/vsce package
```

To inspect the files included in the package before or during packaging:

```bash
npx @vscode/vsce ls
```

## 4. Install Locally in VS Code

**Using the CLI:**

```bash
code --install-extension markdown-pdf-<version>.vsix
```

**Using the VS Code UI:**

1. Open the **Extensions** view (`Ctrl+Shift+X` / `Cmd+Shift+X`).
2. Click the `...` (**Views and More Actions**) menu at the top right of the Extensions sidebar.
3. Select **Install from VSIX...** and choose `markdown-pdf-<version>.vsix`.
4. Reload VS Code if prompted.
