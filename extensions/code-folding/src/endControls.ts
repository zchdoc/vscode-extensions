import * as vscode from "vscode";
import { readFoldingRanges } from "./foldingTarget";

const defaultMinLines = 20;
const defaultLabel = "fold from here";
const inlineArrowLabel = "▴";
const defaultCodeLensIcon = "chevron-up";

type EndControlMode = "off" | "inline" | "codeLens";

export interface EndControlTarget {
  uri: string;
  version: number;
  start: number;
  end: number;
}

export function registerEndControls(action: string): vscode.Disposable {
  const changed = new vscode.EventEmitter<void>();
  const settingsChanged = vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration("codeFolding") || event.affectsConfiguration("editor.folding")
      || event.affectsConfiguration("editor.tabSize") || event.affectsConfiguration("editor.fontSize")
      || event.affectsConfiguration("editor.codeLensFontSize")) {
      changed.fire();
    }
  });
  const editorOptionsChanged = vscode.window.onDidChangeTextEditorOptions(({ textEditor }) => {
    if (getMode(vscode.workspace.getConfiguration("codeFolding", textEditor.document)) === "codeLens") {
      changed.fire();
    }
  });
  const inlayHints = vscode.languages.registerInlayHintsProvider("*", {
    onDidChangeInlayHints: changed.event,
    async provideInlayHints(document, visibleRange, token) {
      return (await readEndControls(document, token, "inline", visibleRange))
        .map(({ position, target, label, display }) => {
          const part = new vscode.InlayHintLabelPart(display);
          part.command = { title: label, command: action, arguments: [target] };
          const tooltip = new vscode.MarkdownString();
          tooltip.isTrusted = { enabledCommands: [action] };
          const query = encodeURIComponent(JSON.stringify([target]));
          tooltip.appendMarkdown("[").appendText(label).appendMarkdown("](command:" + action + "?" + query + ")");
          part.tooltip = tooltip;
          const hint = new vscode.InlayHint(position, [part]);
          hint.paddingLeft = true;
          return hint;
        });
    },
  });
  const codeLenses = vscode.languages.registerCodeLensProvider("*", {
    onDidChangeCodeLenses: changed.event,
    async provideCodeLenses(document, token) {
      return (await readEndControls(document, token, "codeLens"))
        .map(({ position, target, label, display }) => new vscode.CodeLens(
          new vscode.Range(position, position),
          { title: display, tooltip: label, command: action, arguments: [target] },
        ));
    },
  });
  return vscode.Disposable.from(settingsChanged, editorOptionsChanged, inlayHints, codeLenses, changed);
}

interface EndControl {
  position: vscode.Position;
  target: EndControlTarget;
  label: string;
  display: string;
}

async function readEndControls(
  document: vscode.TextDocument,
  token: vscode.CancellationToken,
  mode: EndControlMode,
  visibleRange?: vscode.Range,
): Promise<EndControl[]> {
  const configuration = vscode.workspace.getConfiguration("codeFolding", document);
  const editorSettings = vscode.workspace.getConfiguration("editor", document);
  if (token.isCancellationRequested || getMode(configuration) !== mode
    || !editorSettings.get("folding", true)) {
    return [];
  }
  const version = document.version;
  const ranges = await readFoldingRanges(document).catch(() => []);
  if (token.isCancellationRequested || document.version !== version) {
    return [];
  }

  const configuredMinLines = configuration.get("endCodeLensMinLines", defaultMinLines);
  const minLines = Number.isInteger(configuredMinLines) && configuredMinLines >= 2
    ? configuredMinLines
    : defaultMinLines;
  const configuredLabel = configuration.get<string>("endControlText");
  const label = typeof configuredLabel === "string"
    ? configuredLabel.replace(/[\r\n\t]+/g, " ").trim() || defaultLabel
    : defaultLabel;
  const display = configuration.get("endControlStyle") === "text"
    ? label
    : mode === "codeLens" ? getCodeLensIcon(configuration) : inlineArrowLabel;
  const layout = mode === "codeLens" ? getCodeLensLayout(document, editorSettings) : undefined;
  const uri = document.uri.toString();
  const controls = new Map<number, EndControl>();
  for (const range of ranges) {
    const { start, end } = range;
    if (end - start + 1 < minLines
      || (visibleRange && (end < visibleRange.start.line - 1 || end > visibleRange.end.line))) {
      continue;
    }
    const footer = footerPosition(document, range);
    // CodeLens is drawn above its anchor, so use the line after the footer.
    // There is no CodeLens anchor past EOF.
    const line = footer.line + (mode === "codeLens" ? 1 : 0);
    if (line >= document.lineCount) {
      continue;
    }
    const position = mode === "codeLens" ? new vscode.Position(line, 0) : footer;
    if (controls.has(position.line) || (visibleRange && !visibleRange.contains(position))) {
      continue;
    }
    const padding = layout ? codeLensPadding(document.lineAt(footer.line), document.lineAt(line), layout) : "";
    controls.set(position.line, { position, target: { uri, version, start, end }, label, display: padding + display });
  }
  return [...controls.values()];
}

interface CodeLensLayout {
  tabSize: number;
  fontScale: number;
}

function getCodeLensLayout(
  document: vscode.TextDocument,
  editorSettings: vscode.WorkspaceConfiguration,
): CodeLensLayout {
  const active = vscode.window.activeTextEditor;
  const editor = active?.document === document
    ? active
    : vscode.window.visibleTextEditors.find((candidate) => candidate.document === document);
  const tabSize = Number(editor?.options.tabSize ?? editorSettings.get("tabSize", 4));
  const fontSize = editorSettings.get("fontSize", 14);
  const configuredLensSize = editorSettings.get("codeLensFontSize", 0);
  const lensSize = configuredLensSize >= 5 ? configuredLensSize : Math.floor(fontSize * 0.9);
  const fontScale = fontSize / lensSize;
  return {
    tabSize: Number.isInteger(tabSize) && tabSize > 0 ? tabSize : 4,
    fontScale: Number.isFinite(fontScale) && fontScale > 0 ? fontScale : 1,
  };
}

function codeLensPadding(footer: vscode.TextLine, anchor: vscode.TextLine, layout: CodeLensLayout): string {
  // VS Code places CodeLens at the anchor line's first non-whitespace column.
  const columns = indentColumns(footer, layout.tabSize) - indentColumns(anchor, layout.tabSize);
  // Estimate a code column as 0.6em. Quarter-em spaces avoid depending on
  // the CodeLens font's normal space being as wide as the editor's.
  const spaces = Math.round(columns * layout.fontScale * 0.6 / 0.25);
  // The zero-width word joiner protects the leading spaces from the host's title trim.
  return spaces > 0 ? "\u2060" + "\u2005".repeat(spaces) : "";
}

function indentColumns(line: vscode.TextLine, tabSize: number): number {
  if (line.isEmptyOrWhitespace) {
    return 0;
  }
  let column = 0;
  for (const character of line.text.slice(0, line.firstNonWhitespaceCharacterIndex)) {
    column += character === "\t" ? tabSize - column % tabSize : 1;
  }
  return column;
}

function getCodeLensIcon(configuration: vscode.WorkspaceConfiguration): string {
  const icon = configuration.get<string>("endControlIcon");
  const id = typeof icon === "string" && /^[a-zA-Z0-9-]+$/.test(icon) ? icon : defaultCodeLensIcon;
  return "$(" + id + ")";
}

function getMode(configuration: vscode.WorkspaceConfiguration): EndControlMode {
  const setting = configuration.inspect<EndControlMode>("endControlMode");
  const choices = [
    setting?.globalValue, setting?.workspaceValue, setting?.workspaceFolderValue,
    setting?.globalLanguageValue, setting?.workspaceLanguageValue, setting?.workspaceFolderLanguageValue,
  ];
  if (choices.some((value) => value !== undefined)) {
    return configuration.get<EndControlMode>("endControlMode", "off");
  }
  return configuration.get("showEndCodeLens", false) ? "inline" : "off";
}

function footerPosition(document: vscode.TextDocument, range: vscode.FoldingRange): vscode.Position {
  const { start, end, kind } = range;
  const last = document.lineAt(end);
  if (end + 1 >= document.lineCount || kind !== undefined) {
    return last.range.end;
  }

  // Indentation-based folding can stop just before an aligned closing delimiter.
  const next = document.lineAt(end + 1);
  const opening = document.lineAt(start);
  const closer = /^([}\])])[),;]*\s*(?:\/\/.*)?$/.exec(next.text.trim());
  const opener = closer && ({ "}": "{", "]": "[", ")": "(" } as Record<string, string>)[closer[1]];
  const startsWithBlock = opener === "{" || (opener && opening.text.trimEnd().endsWith(opener));
  if (startsWithBlock
    && opening.firstNonWhitespaceCharacterIndex === next.firstNonWhitespaceCharacterIndex
    && !last.isEmptyOrWhitespace
    && last.firstNonWhitespaceCharacterIndex > next.firstNonWhitespaceCharacterIndex) {
    return next.range.end;
  }
  return last.range.end;
}
