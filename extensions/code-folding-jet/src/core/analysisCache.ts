import * as vscode from "vscode";
import { analyzeDocumentText } from "../analyzers/documentAnalyzer";
import { ConfigManager } from "../config/configManager";
import { DocumentAnalysis } from "./types";
import { matchesExcludePatterns } from "./visibleRanges";

interface CacheEntry {
  version: number;
  configStamp: number;
  analysis: DocumentAnalysis;
}

const EMPTY_ANALYSIS: DocumentAnalysis = {
  ranges: [],
  inlineItems: [],
  summariesByStartLine: new Map(),
};

const SUPPORTED_SCHEMES = new Set(["file", "untitled", "vscode-vfs"]);

export class DocumentAnalysisCache implements vscode.Disposable {
  private readonly cache = new Map<string, CacheEntry>();
  private configStamp = 1;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly configManager: ConfigManager) {
    this.disposables.push(
      configManager.onDidChange(() => {
        this.configStamp += 1;
        this.cache.clear();
      }),
      vscode.workspace.onDidCloseTextDocument((doc) => {
        this.cache.delete(doc.uri.toString());
      }),
    );
  }

  isDocumentEligible(document: vscode.TextDocument): boolean {
    const config = this.configManager.config;
    if (!config.enabled) {
      return false;
    }
    if (!SUPPORTED_SCHEMES.has(document.uri.scheme)) {
      return false;
    }
    if (document.lineCount > config.maxFileLines) {
      return false;
    }
    if (matchesExcludePatterns(document.uri.fsPath || document.uri.path, config.excludePatterns)) {
      return false;
    }
    return true;
  }

  getAnalysis(document: vscode.TextDocument): DocumentAnalysis {
    if (!this.isDocumentEligible(document)) {
      return EMPTY_ANALYSIS;
    }

    const key = document.uri.toString();
    const existing = this.cache.get(key);
    if (
      existing &&
      existing.version === document.version &&
      existing.configStamp === this.configStamp
    ) {
      return existing.analysis;
    }

    const analysis = analyzeDocumentText(
      document.getText(),
      document.languageId,
      this.configManager.config,
    );
    this.cache.set(key, {
      version: document.version,
      configStamp: this.configStamp,
      analysis,
    });
    return analysis;
  }

  invalidate(uri?: vscode.Uri): void {
    if (uri) {
      this.cache.delete(uri.toString());
    } else {
      this.cache.clear();
    }
  }

  dispose(): void {
    this.cache.clear();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
