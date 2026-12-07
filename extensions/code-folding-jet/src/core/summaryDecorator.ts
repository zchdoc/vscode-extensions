import * as vscode from "vscode";
import { ConfigManager } from "../config/configManager";
import { DocumentAnalysisCache } from "./analysisCache";
import { detectFoldedStartLines } from "./visibleRanges";

/**
 * Renders concise, non-intrusive trailing summaries at the end of collapsed lines
 * (JSON key count / id / name / firstKey, Java one-line methods, YAML EnvVar, <editor-fold> desc, etc.).
 */
export class FoldSummaryDecorator implements vscode.Disposable {
  private readonly decorationType: vscode.TextEditorDecorationType;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly configManager: ConfigManager,
    private readonly analysisCache: DocumentAnalysisCache,
  ) {
    this.decorationType = vscode.window.createTextEditorDecorationType({
      isWholeLine: false,
      after: {
        margin: "0 0 0 12px",
        color: new vscode.ThemeColor("editorCodeLens.foreground"),
        fontStyle: "italic",
      },
    });

    this.disposables.push(
      this.decorationType,
      vscode.window.onDidChangeTextEditorVisibleRanges((e) => {
        this.scheduleUpdate(e.textEditor);
      }),
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        if (editor) {
          this.scheduleUpdate(editor);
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
    }, 60);
    this.timers.set(key, timer);
  }

  private updateEditor(editor: vscode.TextEditor): void {
    const config = this.configManager.config;
    if (
      !config.enabled ||
      !config.summary.enabled ||
      !this.analysisCache.isDocumentEligible(editor.document)
    ) {
      editor.setDecorations(this.decorationType, []);
      return;
    }

    const visibleLineRanges = editor.visibleRanges.map((r) => ({
      startLine: r.start.line,
      endLine: r.end.line,
    }));
    const foldedStartLines = detectFoldedStartLines(visibleLineRanges);

    if (foldedStartLines.size === 0) {
      editor.setDecorations(this.decorationType, []);
      return;
    }

    const analysis = this.analysisCache.getAnalysis(editor.document);
    const decorations: vscode.DecorationOptions[] = [];

    for (const [startLine, hiddenLines] of foldedStartLines.entries()) {
      if (startLine < 0 || startLine >= editor.document.lineCount) {
        continue;
      }

      const semanticSummary = analysis.summariesByStartLine.get(startLine);
      let label: string | undefined;
      if (semanticSummary) {
        label = `⟨ ${semanticSummary} ⟩`;
      } else if (config.summary.showLineCountFallback) {
        label = `⟨ ${hiddenLines} ${hiddenLines === 1 ? "line" : "lines"} ⟩`;
      }

      if (!label) {
        continue;
      }

      const endChar = editor.document.lineAt(startLine).text.length;
      const pos = new vscode.Position(startLine, endChar);
      decorations.push({
        range: new vscode.Range(pos, pos),
        renderOptions: {
          after: {
            contentText: label,
          },
        },
      });
    }

    editor.setDecorations(this.decorationType, decorations);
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
