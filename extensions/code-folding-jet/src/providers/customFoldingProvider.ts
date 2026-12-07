import * as vscode from "vscode";
import { DocumentAnalysisCache } from "../core/analysisCache";
import { NativeFoldingKind } from "../core/types";

/**
 * Non-invasive FoldingRangeProvider:
 * Only contributes supplementary ranges that language servers commonly omit
 * (e.g. JetBrains <editor-fold>, #region, file headers, stacked Java annotations,
 * consecutive // comments, Markdown tables/front-matter/TOC, K8s EnvVar/ExecAction).
 */
export class CustomFoldingRangeProvider implements vscode.FoldingRangeProvider {
  constructor(private readonly analysisCache: DocumentAnalysisCache) {}

  provideFoldingRanges(
    document: vscode.TextDocument,
    _context: vscode.FoldingContext,
    token: vscode.CancellationToken,
  ): vscode.FoldingRange[] | undefined {
    if (token.isCancellationRequested || !this.analysisCache.isDocumentEligible(document)) {
      return undefined;
    }

    const analysis = this.analysisCache.getAnalysis(document);
    const results: vscode.FoldingRange[] = [];
    const seen = new Set<string>();

    for (const item of analysis.ranges) {
      if (!item.provideRange || item.endLine <= item.startLine) {
        continue;
      }
      const key = `${item.startLine}:${item.endLine}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      results.push(new vscode.FoldingRange(item.startLine, item.endLine, mapKind(item.kind)));
    }

    return results.length > 0 ? results : undefined;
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
