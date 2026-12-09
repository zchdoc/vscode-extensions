import * as vscode from "vscode";
import { resolveCanonicalLanguageId } from "../analyzers/languageFamily";
import { ConfigManager } from "../config/configManager";
import { DocumentAnalysisCache } from "../core/analysisCache";
import { computeIndentationRanges } from "../core/indentationRanges";
import { DetectedRange, NativeFoldingKind } from "../core/types";

const DELIMITER_BLOCK_CATEGORIES = new Set(["braceBlock", "jsonObject", "jsonArray"]);

/**
 * Non-invasive FoldingRangeProvider with full indentation & native range preservation,
 * dynamic VS Code `language-configuration.json` awareness, and live refresh support
 * (`onDidChangeFoldingRanges`) when document language or folding strategy changes.
 */
export class CustomFoldingRangeProvider
  implements vscode.FoldingRangeProvider, vscode.Disposable
{
  private readonly emitter = new vscode.EventEmitter<void>();
  readonly onDidChangeFoldingRanges = this.emitter.event;

  private readonly probingUris = new Set<string>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly analysisCache: DocumentAnalysisCache,
    configManager: ConfigManager,
  ) {
    this.disposables.push(
      this.emitter,
      configManager.onDidChange(() => {
        this.refresh();
      }),
      analysisCache.languageRegistry.onDidChange(() => {
        this.refresh();
      }),
    );
  }

  refresh(): void {
    this.emitter.fire();
  }

  async provideFoldingRanges(
    document: vscode.TextDocument,
    _context: vscode.FoldingContext,
    token: vscode.CancellationToken,
  ): Promise<vscode.FoldingRange[] | undefined> {
    const uriKey = document.uri.toString();
    // Re-entrant call triggered by our own probe below -> yield so VS Code queries other providers / indent fallback
    if (this.probingUris.has(uriKey)) {
      return undefined;
    }
    if (token.isCancellationRequested || !this.analysisCache.isDocumentEligible(document)) {
      return undefined;
    }

    const isOverridden = this.analysisCache.languageRegistry.hasOverride(document.uri);
    const effectiveLang = resolveCanonicalLanguageId(
      this.analysisCache.getEffectiveLanguageId(document),
    );
    const analysis = this.analysisCache.getAnalysis(document);
    const supplementary = analysis.ranges.filter(
      (item) =>
        item.endLine > item.startLine &&
        (item.provideRange || (isOverridden && item.category !== "braceBlock")),
    );

    if (supplementary.length === 0 && !isOverridden) {
      return undefined;
    }

    const otherRanges = await this.probeOtherProviders(document.uri);
    if (token.isCancellationRequested) {
      return undefined;
    }

    const results: vscode.FoldingRange[] = [];
    const usedStartLines = new Set<number>();

    const pushDetected = (item: DetectedRange): void => {
      if (usedStartLines.has(item.startLine)) {
        return;
      }
      const isDelimiterBlock = DELIMITER_BLOCK_CATEGORIES.has(item.category);
      const foldEnd =
        isDelimiterBlock && item.endLine > item.startLine + 1 ? item.endLine - 1 : item.endLine;
      if (foldEnd <= item.startLine) {
        return;
      }
      usedStartLines.add(item.startLine);
      results.push(new vscode.FoldingRange(item.startLine, foldEnd, mapKind(item.kind)));
    };

    // If user manually selected a specific folding strategy (e.g. JSON/Batch/Markdown on a plaintext file),
    // prioritize that strategy's structural ranges before raw indentation fallback.
    if (effectiveLang === "bat" || isOverridden) {
      const prioritized = analysis.ranges
        .filter((r) => r.endLine > r.startLine && (effectiveLang !== "bat" || r.category === "methodBody" || r.category === "braceBlock"))
        .sort((a, b) => b.endLine - b.startLine - (a.endLine - a.startLine));
      for (const item of prioritized) {
        pushDetected(item);
      }
    }

    // Preserve all ranges from other active providers OR VS Code's built-in IndentRangeProvider fallback
    for (const r of otherRanges) {
      if (r.end > r.start && !usedStartLines.has(r.start)) {
        usedStartLines.add(r.start);
        results.push(new vscode.FoldingRange(r.start, r.end, r.kind));
      }
    }

    // Fallback local indentation computation if probe returned nothing at all
    if (otherRanges.length === 0) {
      const lines = document.getText().split(/\r?\n/);
      for (const r of computeIndentationRanges(lines)) {
        if (r.endLine > r.startLine && !usedStartLines.has(r.startLine)) {
          usedStartLines.add(r.startLine);
          results.push(new vscode.FoldingRange(r.startLine, r.endLine));
        }
      }
    }

    // Append our supplementary ranges (prefer wider span when two constructs start on the same line)
    const sortedSupplementary = [...supplementary].sort(
      (a, b) => b.endLine - b.startLine - (a.endLine - a.startLine),
    );
    for (const item of sortedSupplementary) {
      pushDetected(item);
    }

    // Ensure any unindented brace / JSON container blocks not yet covered on their startLine are also foldable
    for (const item of analysis.ranges) {
      if (DELIMITER_BLOCK_CATEGORIES.has(item.category) && item.endLine > item.startLine) {
        pushDetected(item);
      }
    }

    return results.length > 0 ? results : undefined;
  }

  private async probeOtherProviders(uri: vscode.Uri): Promise<vscode.FoldingRange[]> {
    const key = uri.toString();
    this.probingUris.add(key);
    try {
      const ranges = await vscode.commands.executeCommand<vscode.FoldingRange[]>(
        "vscode.executeFoldingRangeProvider",
        uri,
      );
      return Array.isArray(ranges) ? ranges : [];
    } catch {
      return [];
    } finally {
      this.probingUris.delete(key);
    }
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}

function mapKind(kind?: NativeFoldingKind): vscode.FoldingRangeKind | undefined {
  switch (kind) {
    case "comment":
      return vscode.FoldingRangeKind.Comment;
    case "imports":
      return vscode.FoldingRangeKind.Imports;
    case "region":
      return vscode.FoldingRangeKind.Region;
    default:
      return undefined;
  }
}
