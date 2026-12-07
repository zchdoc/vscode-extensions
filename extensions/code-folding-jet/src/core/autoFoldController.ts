import * as vscode from "vscode";
import { selectAutoFoldRanges } from "../analyzers/documentAnalyzer";
import { ConfigManager } from "../config/configManager";
import { DocumentAnalysisCache } from "./analysisCache";
import { LineRange } from "./types";

const METHOD_SYMBOL_KINDS = new Set([
  vscode.SymbolKind.Method,
  vscode.SymbolKind.Function,
  vscode.SymbolKind.Constructor,
]);

/**
 * Controls JetBrains-style "Fold by default" when documents are opened:
 * - Tracks already-folded documents per open lifecycle so switching tabs never re-folds manual unfolds
 * - Protects cursor/selection location (e.g., Go to Definition into a method body won't collapse it)
 * - Runs a fast local pass first, then a debounced LSP symbol pass when `methodBodies` is enabled
 */
export class AutoFoldController implements vscode.Disposable {
  private readonly foldedUris = new Set<string>();
  private readonly pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly configManager: ConfigManager,
    private readonly analysisCache: DocumentAnalysisCache,
  ) {
    this.disposables.push(
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        if (editor) {
          this.scheduleAutoFold(editor);
        }
      }),
      vscode.workspace.onDidCloseTextDocument((doc) => {
        const key = doc.uri.toString();
        this.foldedUris.delete(key);
        this.clearTimer(key);
      }),
    );
  }

  /** Trigger auto-fold for the currently active editor on extension activation. */
  initializeActiveEditor(): void {
    const editor = vscode.window.activeTextEditor;
    if (editor) {
      this.scheduleAutoFold(editor);
    }
  }

  /** Manually re-apply default folding rules to an editor (ignores once-per-open guard). */
  async applyDefaultFolding(editor: vscode.TextEditor): Promise<number> {
    const doc = editor.document;
    if (!this.analysisCache.isDocumentEligible(doc)) {
      return 0;
    }

    const config = this.configManager.config;
    const analysis = this.analysisCache.getAnalysis(doc);
    const selected: LineRange[] = selectAutoFoldRanges(analysis.ranges, config).map((r) => ({
      startLine: r.startLine,
      endLine: r.endLine,
    }));

    if (config.general.methodBodies) {
      const symbolMethods = await fetchMethodBodyRanges(doc);
      selected.push(...symbolMethods);
    }

    return this.executeFoldForRanges(editor, selected, false);
  }

  private scheduleAutoFold(editor: vscode.TextEditor): void {
    const config = this.configManager.config;
    if (!config.enabled || !config.autoFoldOnOpen) {
      return;
    }

    const doc = editor.document;
    if (!this.analysisCache.isDocumentEligible(doc)) {
      return;
    }

    const key = doc.uri.toString();
    if (this.foldedUris.has(key)) {
      return;
    }

    this.foldedUris.add(key);
    this.clearTimer(key);

    // Phase 1: fast local pass
    const timer = setTimeout(async () => {
      this.pendingTimers.delete(key);
      const active = vscode.window.activeTextEditor;
      if (!active || active.document.uri.toString() !== key) {
        return;
      }

      const currentConfig = this.configManager.config;
      if (!currentConfig.enabled || !currentConfig.autoFoldOnOpen) {
        return;
      }

      const analysis = this.analysisCache.getAnalysis(active.document);
      const localTargets: LineRange[] = selectAutoFoldRanges(analysis.ranges, currentConfig).map(
        (r) => ({ startLine: r.startLine, endLine: r.endLine }),
      );

      if (localTargets.length > 0) {
        await this.executeFoldForRanges(
          active,
          localTargets,
          currentConfig.protectCursorOnAutoFold,
        );
      }

      // Phase 2: LSP catch-up for cross-language method bodies
      if (currentConfig.general.methodBodies) {
        const lspTimer = setTimeout(async () => {
          this.pendingTimers.delete(`${key}:lsp`);
          const latest = vscode.window.activeTextEditor;
          if (!latest || latest.document.uri.toString() !== key) {
            return;
          }
          const methodRanges = await fetchMethodBodyRanges(latest.document);
          if (methodRanges.length > 0) {
            await this.executeFoldForRanges(
              latest,
              methodRanges,
              this.configManager.config.protectCursorOnAutoFold,
            );
          }
        }, 450);
        this.pendingTimers.set(`${key}:lsp`, lspTimer);
      }
    }, 60);

    this.pendingTimers.set(key, timer);
  }

  private async executeFoldForRanges(
    editor: vscode.TextEditor,
    ranges: readonly LineRange[],
    protectCursor: boolean,
  ): Promise<number> {
    if (ranges.length === 0 || vscode.window.activeTextEditor !== editor) {
      return 0;
    }

    const lineSet = new Set<number>();
    for (const r of ranges) {
      if (r.endLine <= r.startLine || r.startLine < 0 || r.startLine >= editor.document.lineCount) {
        continue;
      }
      if (protectCursor && isRangeProtectedByCursor(r, editor.selections)) {
        continue;
      }
      lineSet.add(r.startLine);
    }

    const selectionLines = Array.from(lineSet).sort((a, b) => a - b);
    if (selectionLines.length === 0) {
      return 0;
    }

    try {
      await vscode.commands.executeCommand("editor.fold", {
        levels: 1,
        direction: "down",
        selectionLines,
      });
    } catch {
      return 0;
    }

    return selectionLines.length;
  }

  private clearTimer(key: string): void {
    const t1 = this.pendingTimers.get(key);
    if (t1) {
      clearTimeout(t1);
      this.pendingTimers.delete(key);
    }
    const t2 = this.pendingTimers.get(`${key}:lsp`);
    if (t2) {
      clearTimeout(t2);
      this.pendingTimers.delete(`${key}:lsp`);
    }
  }

  dispose(): void {
    for (const timer of this.pendingTimers.values()) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();
    this.foldedUris.clear();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}

export function isRangeProtectedByCursor(
  range: LineRange,
  selections: readonly vscode.Selection[],
): boolean {
  for (const sel of selections) {
    // Freshly opened file starts at (0,0); do not block folding a top-of-file header at line 0.
    const isInitialOrigin =
      sel.isEmpty && sel.active.line === 0 && sel.active.character === 0 && range.startLine === 0;
    if (isInitialOrigin) {
      continue;
    }
    if (sel.start.line <= range.endLine && sel.end.line >= range.startLine) {
      return true;
    }
  }
  return false;
}

export async function fetchMethodBodyRanges(document: vscode.TextDocument): Promise<LineRange[]> {
  const results: LineRange[] = [];
  try {
    const symbols = await vscode.commands.executeCommand<
      Array<vscode.DocumentSymbol | vscode.SymbolInformation>
    >("vscode.executeDocumentSymbolProvider", document.uri);

    if (!Array.isArray(symbols)) {
      return results;
    }

    const visit = (item: vscode.DocumentSymbol | vscode.SymbolInformation): void => {
      if ("range" in item) {
        if (METHOD_SYMBOL_KINDS.has(item.kind) && item.range.end.line > item.range.start.line) {
          // Prefer selectionRange.start.line (the actual method declaration line, skipping decorators/annotations above)
          const startLine = Math.max(item.range.start.line, item.selectionRange.start.line);
          if (item.range.end.line > startLine) {
            results.push({ startLine, endLine: item.range.end.line });
          }
        }
        for (const child of item.children) {
          visit(child);
        }
      } else if ("location" in item) {
        if (
          METHOD_SYMBOL_KINDS.has(item.kind) &&
          item.location.range.end.line > item.location.range.start.line
        ) {
          results.push({
            startLine: item.location.range.start.line,
            endLine: item.location.range.end.line,
          });
        }
      }
    };

    for (const sym of symbols) {
      visit(sym);
    }
  } catch {
    // Ignore when no DocumentSymbolProvider is available.
  }
  return results;
}
