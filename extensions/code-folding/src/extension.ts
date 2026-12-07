import * as vscode from "vscode";
import { findFoldingTarget, readFoldingRanges } from "./foldingTarget";

const foldFromEndCommand = "codeFolding.foldFromEnd";
const minimumCodeLensLines = 20;

interface LineMenuTarget {
  uri: vscode.Uri;
  lineNumber: number;
}

interface CodeLensTarget {
  uri: vscode.Uri;
  version: number;
  start: number;
  end: number;
}

export function activate(context: vscode.ExtensionContext): void {
  let foldRequest = 0;
  const codeLensChanged = new vscode.EventEmitter<void>();

  context.subscriptions.push(
    codeLensChanged,
    vscode.window.onDidChangeActiveTextEditor(() => { foldRequest++; }),
    vscode.window.onDidChangeTextEditorSelection(({ textEditor }) => {
      if (textEditor === vscode.window.activeTextEditor) {
        foldRequest++;
      }
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("codeFolding.showEndCodeLens") || event.affectsConfiguration("editor.folding")) {
        codeLensChanged.fire();
      }
    }),
    vscode.commands.registerCommand(foldFromEndCommand, async (argument?: unknown) => {
      const codeLens = isCodeLensTarget(argument) ? argument : undefined;
      const lineMenu = isLineMenuTarget(argument) ? argument : undefined;
      if (argument !== undefined && !codeLens && !lineMenu) {
        return;
      }

      const editor = await focusTextEditor(codeLens?.uri ?? lineMenu?.uri);
      if (!editor || !canFold(editor)) {
        return;
      }
      const { document } = editor;
      const version = document.version;
      const request = ++foldRequest;
      if (codeLens && codeLens.version !== version) {
        return;
      }
      const line = lineMenu ? lineMenu.lineNumber - 1 : editor.selection.active.line;
      if (line < 0 || line >= document.lineCount) {
        return;
      }
      const position = lineMenu ? new vscode.Position(line, 0) : editor.selection.active;
      const isCurrent = () => request === foldRequest
        && vscode.window.activeTextEditor === editor
        && document.version === version;

      try {
        const ranges = await readFoldingRanges(document);
        if (!isCurrent()) {
          return;
        }
        if (ranges.length === 0) {
          status(vscode.l10n.t("This file has no available folding ranges."));
          return;
        }
        const target = codeLens
          ? ranges.find(({ start, end }) => start === codeLens.start && end === codeLens.end)
          : await findFoldingTarget(document, ranges, position, !lineMenu);
        if (!isCurrent() || !foldingEnabled(document)) {
          return;
        }
        if (!target) {
          status(vscode.l10n.t("No unambiguous foldable block was found at this position."));
          return;
        }
        await vscode.commands.executeCommand("editor.fold", {
          selectionLines: [target.start],
          levels: 1,
          direction: "down",
        });
      } catch (error) {
        if (isCurrent()) {
          reportCommandError(error);
        }
      }
    }),
    vscode.commands.registerCommand("codeFolding.foldAll", (argument?: unknown) => {
      foldRequest++;
      return foldFile("editor.foldAll", argument);
    }),
    vscode.commands.registerCommand("codeFolding.unfoldAll", (argument?: unknown) => {
      foldRequest++;
      return foldFile("editor.unfoldAll", argument);
    }),
    vscode.languages.registerCodeLensProvider("*", {
      onDidChangeCodeLenses: codeLensChanged.event,
      provideCodeLenses: provideEndCodeLenses,
    }),
  );
}

async function provideEndCodeLenses(
  document: vscode.TextDocument,
  token: vscode.CancellationToken,
): Promise<vscode.CodeLens[]> {
  if (!vscode.workspace.getConfiguration("codeFolding", document).get<boolean>("showEndCodeLens")
    || !foldingEnabled(document)) {
    return [];
  }
  const version = document.version;
  const ranges = await readFoldingRanges(document).catch(() => []);
  if (token.isCancellationRequested || document.version !== version) {
    return [];
  }
  const lenses = new Map<number, vscode.CodeLens>();
  for (const { start, end } of ranges) {
    if (end - start + 1 < minimumCodeLensLines || lenses.has(end)) {
      continue;
    }
    const target: CodeLensTarget = { uri: document.uri, version, start, end };
    lenses.set(end, new vscode.CodeLens(new vscode.Range(end, 0, end, 0), {
      title: vscode.l10n.t("Fold This Block"),
      command: foldFromEndCommand,
      arguments: [target],
    }));
  }
  return [...lenses.values()];
}

async function foldFile(command: "editor.foldAll" | "editor.unfoldAll", argument: unknown): Promise<void> {
  try {
    if (argument !== undefined && !(argument instanceof vscode.Uri)) {
      status(vscode.l10n.t("Focus the text editor you want to fold and run the command again."));
      return;
    }
    const editor = await focusTextEditor(argument);
    if (editor && canFold(editor) && vscode.window.activeTextEditor === editor) {
      await vscode.commands.executeCommand(command);
    }
  } catch (error) {
    reportCommandError(error);
  }
}

async function focusTextEditor(uri?: vscode.Uri): Promise<vscode.TextEditor | undefined> {
  const active = vscode.window.activeTextEditor;
  if (!uri && active && isPlainTextEditor(active)) {
    return active;
  }
  if (uri) {
    const visible = vscode.window.visibleTextEditors.filter((editor) =>
      editor.document.uri.toString() === uri.toString() && isPlainTextEditor(editor));
    // Menu and CodeLens arguments identify the document, not the view column.
    // If it is open twice, a mouse command must not guess which copy to fold.
    if (visible.length === 1) {
      const editor = visible[0];
      if (editor === active) {
        return editor;
      }
      const focused = await vscode.window.showTextDocument(editor.document, {
        viewColumn: editor.viewColumn,
        preserveFocus: false,
      }).then(undefined, () => undefined);
      if (focused === editor && vscode.window.activeTextEditor === editor) {
        return editor;
      }
    }
  }
  status(vscode.l10n.t("Focus the text editor you want to fold and run the command again."));
  return undefined;
}

function isPlainTextEditor(editor: vscode.TextEditor): boolean {
  const group = vscode.window.tabGroups.all.find((group) => group.viewColumn === editor.viewColumn);
  const input = group?.activeTab?.input;
  return input instanceof vscode.TabInputText && input.uri.toString() === editor.document.uri.toString();
}

function foldingEnabled(document: vscode.TextDocument): boolean {
  return vscode.workspace.getConfiguration("editor", document).get("folding", true);
}

function canFold(editor: vscode.TextEditor): boolean {
  if (foldingEnabled(editor.document)) {
    return true;
  }
  status(vscode.l10n.t("Folding is disabled for this editor."));
  return false;
}

function isLineMenuTarget(argument: unknown): argument is LineMenuTarget {
  return typeof argument === "object" && argument !== null
    && "uri" in argument && argument.uri instanceof vscode.Uri
    && "lineNumber" in argument && Number.isInteger(argument.lineNumber);
}

function isCodeLensTarget(argument: unknown): argument is CodeLensTarget {
  return typeof argument === "object" && argument !== null
    && "uri" in argument && argument.uri instanceof vscode.Uri
    && "version" in argument && Number.isInteger(argument.version)
    && "start" in argument && Number.isInteger(argument.start)
    && "end" in argument && Number.isInteger(argument.end);
}

function status(message: string): void {
  vscode.window.setStatusBarMessage(message, 4000);
}

function reportCommandError(error: unknown): void {
  console.error("Code Folding command failed", error);
  status(vscode.l10n.t("Code Folding could not run the editor's folding command."));
}
