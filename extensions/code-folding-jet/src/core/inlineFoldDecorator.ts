import * as vscode from "vscode";
import { ConfigManager } from "../config/configManager";
import { DocumentAnalysisCache } from "./analysisCache";

/**
 * Cursor-aware inline folding decorator:
 * - Visually folds long base64 Data URIs, Markdown link URLs, and HTML/Vue style attributes
 * - Immediately reveals the raw text whenever any cursor or selection enters that line
 */
export class InlineFoldDecorator implements vscode.Disposable {
  private readonly hiddenDecoration: vscode.TextEditorDecorationType;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly configManager: ConfigManager,
    private readonly analysisCache: DocumentAnalysisCache,
  ) {
    this.hiddenDecoration = vscode.window.createTextEditorDecorationType({
      textDecoration: "none; display: none;",
      after: {
        contentText: "…",
        color: new vscode.ThemeColor("editorCodeLens.foreground"),
        backgroundColor: new vscode.ThemeColor("editor.selectionHighlightBackground"),
        border: "1px solid",
        borderColor: new vscode.ThemeColor("editorWidget.border"),
        margin: "0 2px",
      },
    });

    this.disposables.push(
      this.hiddenDecoration,
      vscode.window.onDidChangeTextEditorSelection((e) => {
        this.updateEditor(e.textEditor);
      }),
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        if (editor) {
          this.updateEditor(editor);
        }
      }),
      vscode.workspace.onDidChangeTextDocument((e) => {
        for (const editor of vscode.window.visibleTextEditors) {
          if (editor.document === e.document) {
            this.scheduleUpdate(editor);
          }
        }
      }),
      configManager.onDidChange(() => {
        this.refreshAllVisibleEditors();
      }),
    );
  }

  refreshAllVisibleEditors(): void {
    for (const editor of vscode.window.visibleTextEditors) {
      this.updateEditor(editor);
    }
  }

  private scheduleUpdate(editor: vscode.TextEditor): void {
    const key = editor.document.uri.toString();
    const existing = this.timers.get(key);
    if (existing) {
      clearTimeout(existing);
    }
    const timer = setTimeout(() => {
      this.timers.delete(key);
      if (vscode.window.visibleTextEditors.includes(editor)) {
        this.updateEditor(editor);
      }
    }, 80);
    this.timers.set(key, timer);
  }

  private updateEditor(editor: vscode.TextEditor): void {
    const config = this.configManager.config;
    if (
      !config.enabled ||
      !config.inline.enabled ||
      !this.analysisCache.isDocumentEligible(editor.document)
    ) {
      editor.setDecorations(this.hiddenDecoration, []);
      return;
    }

    const analysis = this.analysisCache.getAnalysis(editor.document);
    if (analysis.inlineItems.length === 0) {
      editor.setDecorations(this.hiddenDecoration, []);
      return;
    }

    const activeLines = new Set<number>();
    for (const sel of editor.selections) {
      for (let l = sel.start.line; l <= sel.end.line; l += 1) {
        activeLines.add(l);
      }
    }

    const decorations: vscode.DecorationOptions[] = [];
    for (const item of analysis.inlineItems) {
      // Automatically expand whenever the cursor/selection is on that line
      if (activeLines.has(item.line)) {
        continue;
      }
      if (item.line >= editor.document.lineCount) {
        continue;
      }
      decorations.push({
        range: new vscode.Range(item.line, item.startChar, item.line, item.endChar),
        renderOptions: {
          after: {
            contentText: item.placeholder,
          },
        },
      });
    }

    editor.setDecorations(this.hiddenDecoration, decorations);
  }

  dispose(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
