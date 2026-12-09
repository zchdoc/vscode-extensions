import * as vscode from "vscode";
import { ConfigManager } from "../config/configManager";
import { DocumentAnalysisCache } from "../core/analysisCache";
import { formatBottomFoldText, resolveBottomFoldTargets } from "../core/bottomFoldResolver";
import { BottomFoldPosition, BottomFoldTarget, LineRange } from "../core/types";

export interface FoldRangeCommandArgs {
  uri: string;
  startLine: number;
  endLine: number;
}

interface TargetCacheEntry {
  version: number;
  minLines: number;
  position: BottomFoldPosition;
  timestamp: number;
  targets: BottomFoldTarget[];
}

interface SymbolInfoResult {
  namesByStartLine: Map<number, string>;
  blockRanges: LineRange[];
}

const TARGET_CACHE_TTL_MS = 2500;

const BLOCK_SYMBOL_KINDS = new Set([
  vscode.SymbolKind.Class,
  vscode.SymbolKind.Interface,
  vscode.SymbolKind.Enum,
  vscode.SymbolKind.Struct,
  vscode.SymbolKind.Module,
  vscode.SymbolKind.Namespace,
  vscode.SymbolKind.Method,
  vscode.SymbolKind.Function,
  vscode.SymbolKind.Constructor,
]);

/**
 * Unified Bottom-of-Block Folding provider supporting:
 * 1. CodeLens single-click button (`codelens` / `both`)
 * 2. InlayHint trailing badge at closing brace (`inlayHint` / `both`)
 * 3. Hover quick-fold link at closing line (`codelens` / `inlayHint` / `both` / `hoverOnly`)
 */
export class BottomFoldProvider
  implements
    vscode.CodeLensProvider,
    vscode.InlayHintsProvider,
    vscode.HoverProvider,
    vscode.Disposable
{
  private readonly codeLensEmitter = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this.codeLensEmitter.event;

  private readonly inlayHintEmitter = new vscode.EventEmitter<void>();
  readonly onDidChangeInlayHints = this.inlayHintEmitter.event;

  private readonly targetCache = new Map<string, TargetCacheEntry>();
  private readonly warmupTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly configManager: ConfigManager,
    private readonly analysisCache: DocumentAnalysisCache,
  ) {
    this.disposables.push(
      this.codeLensEmitter,
      this.inlayHintEmitter,
      configManager.onDidChange(() => {
        this.targetCache.clear();
        this.refresh();
      }),
      vscode.workspace.onDidChangeTextDocument((e) => {
        this.targetCache.delete(e.document.uri.toString());
      }),
      vscode.workspace.onDidCloseTextDocument((doc) => {
        const key = doc.uri.toString();
        this.targetCache.delete(key);
        const timer = this.warmupTimers.get(key);
        if (timer) {
          clearTimeout(timer);
          this.warmupTimers.delete(key);
        }
      }),
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        if (!editor) {
          return;
        }
        const key = editor.document.uri.toString();
        if (this.warmupTimers.has(key)) {
          return;
        }
        // Schedule a one-time refresh after LSP warm-up (especially helpful for Java/jdtls)
        const timer = setTimeout(() => {
          this.warmupTimers.delete(key);
          this.targetCache.delete(key);
          this.refresh();
        }, 1200);
        this.warmupTimers.set(key, timer);
      }),
    );
  }

  refresh(): void {
    this.codeLensEmitter.fire();
    this.inlayHintEmitter.fire();
  }

  async getTargets(document: vscode.TextDocument): Promise<BottomFoldTarget[]> {
    const config = this.configManager.config;
    if (!this.analysisCache.isDocumentEligible(document) || config.bottomFold.mode === "off") {
      return [];
    }

    const key = document.uri.toString();
    const cached = this.targetCache.get(key);
    const now = Date.now();
    if (
      cached &&
      cached.version === document.version &&
      cached.minLines === config.bottomFold.minLines &&
      cached.position === config.bottomFold.position &&
      now - cached.timestamp < TARGET_CACHE_TTL_MS
    ) {
      return cached.targets;
    }

    const lines = document.getText().split(/\r?\n/);
    const [foldingRanges, symbolInfo] = await Promise.all([
      fetchAllFoldingRanges(document, this.analysisCache),
      fetchSymbolInfo(document, lines),
    ]);

    // Merge LSP DocumentSymbol method/class ranges so methods are always detected reliably
    const mergedMap = new Map<string, LineRange>();
    for (const r of foldingRanges) {
      mergedMap.set(`${r.startLine}:${r.endLine}`, r);
    }
    for (const sr of symbolInfo.blockRanges) {
      const alreadyCovered = foldingRanges.some(
        (existing) =>
          Math.abs(existing.startLine - sr.startLine) <= 2 &&
          Math.abs(existing.endLine - sr.endLine) <= 2,
      );
      if (!alreadyCovered) {
        mergedMap.set(`${sr.startLine}:${sr.endLine}`, sr);
      }
    }

    const matchingEditor = vscode.window.visibleTextEditors.find(
      (e) => e.document.uri.toString() === key,
    );
    const tabSize =
      matchingEditor && typeof matchingEditor.options.tabSize === "number"
        ? matchingEditor.options.tabSize
        : 4;

    const targets = resolveBottomFoldTargets({
      ranges: Array.from(mergedMap.values()),
      lines,
      symbolNamesByStartLine: symbolInfo.namesByStartLine,
      minLines: config.bottomFold.minLines,
      position: config.bottomFold.position,
      tabSize,
    });

    this.targetCache.set(key, {
      version: document.version,
      minLines: config.bottomFold.minLines,
      position: config.bottomFold.position,
      timestamp: now,
      targets,
    });

    return targets;
  }

  async provideCodeLenses(
    document: vscode.TextDocument,
    token: vscode.CancellationToken,
  ): Promise<vscode.CodeLens[]> {
    const mode = this.configManager.config.bottomFold.mode;
    if (mode !== "codelens" && mode !== "both") {
      return [];
    }
    if (token.isCancellationRequested) {
      return [];
    }

    const targets = await this.getTargets(document);
    if (token.isCancellationRequested) {
      return [];
    }

    const displayOpts = this.configManager.config.bottomFold;
    return targets.map((target) => {
      const range = new vscode.Range(target.codeLensLine, 0, target.codeLensLine, 0);
      const args: FoldRangeCommandArgs = {
        uri: document.uri.toString(),
        startLine: target.startLine,
        endLine: target.endLine,
      };
      return new vscode.CodeLens(range, {
        title: formatBottomFoldText(target, displayOpts, "codelens"),
        tooltip: `Click to fold ${target.label} (lines ${target.startLine + 1}–${target.closingLine + 1}, ${target.lineCount} lines)`,
        command: "jetfold.foldRangeAt",
        arguments: [args],
      });
    });
  }

  async provideInlayHints(
    document: vscode.TextDocument,
    range: vscode.Range,
    token: vscode.CancellationToken,
  ): Promise<vscode.InlayHint[]> {
    const mode = this.configManager.config.bottomFold.mode;
    if (mode !== "inlayHint" && mode !== "both") {
      return [];
    }
    if (token.isCancellationRequested) {
      return [];
    }

    const targets = await this.getTargets(document);
    if (token.isCancellationRequested) {
      return [];
    }

    const displayOpts = this.configManager.config.bottomFold;
    const hints: vscode.InlayHint[] = [];
    for (const target of targets) {
      if (target.closingLine < range.start.line || target.closingLine > range.end.line) {
        continue;
      }
      if (target.closingLine >= document.lineCount) {
        continue;
      }

      const lineLength = document.lineAt(target.closingLine).text.length;
      const pos = new vscode.Position(target.closingLine, lineLength);
      const args: FoldRangeCommandArgs = {
        uri: document.uri.toString(),
        startLine: target.startLine,
        endLine: target.endLine,
      };

      const part = new vscode.InlayHintLabelPart(
        formatBottomFoldText(target, displayOpts, "inlayHint"),
      );
      part.command = {
        title: `Fold ${target.label}`,
        command: "jetfold.foldRangeAt",
        arguments: [args],
      };
      part.tooltip = buildFoldCommandMarkdown(target, args, true);

      const hint = new vscode.InlayHint(pos, [part], vscode.InlayHintKind.Parameter);
      hint.paddingLeft = true;
      hints.push(hint);
    }

    return hints;
  }

  async provideHover(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken,
  ): Promise<vscode.Hover | undefined> {
    const mode = this.configManager.config.bottomFold.mode;
    if (mode === "off" || token.isCancellationRequested) {
      return undefined;
    }

    const targets = await this.getTargets(document);
    if (token.isCancellationRequested) {
      return undefined;
    }

    const match = targets.find((t) => t.closingLine === position.line);
    if (!match) {
      return undefined;
    }

    const args: FoldRangeCommandArgs = {
      uri: document.uri.toString(),
      startLine: match.startLine,
      endLine: match.endLine,
    };

    const md = buildFoldCommandMarkdown(match, args, false);
    return new vscode.Hover(md);
  }

  dispose(): void {
    for (const timer of this.warmupTimers.values()) {
      clearTimeout(timer);
    }
    this.warmupTimers.clear();
    this.targetCache.clear();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}

function buildFoldCommandMarkdown(
  target: BottomFoldTarget,
  args: FoldRangeCommandArgs,
  includeCtrlHint: boolean,
): vscode.MarkdownString {
  const encoded = encodeURIComponent(JSON.stringify([args]));
  const link = `[$(fold-up) Fold \`${escapeMarkdown(target.label)}\` (lines ${target.startLine + 1}–${target.closingLine + 1}, ${target.lineCount} lines)](command:jetfold.foldRangeAt?${encoded})`;
  const text = includeCtrlHint ? `${link}\n\n_Tip: Ctrl/Cmd + Click the inline badge directly._` : link;
  const md = new vscode.MarkdownString(text);
  md.isTrusted = true;
  md.supportThemeIcons = true;
  return md;
}

function escapeMarkdown(value: string): string {
  return value.replace(/[`\\[\]()]/g, "\\$&");
}

export async function fetchAllFoldingRanges(
  document: vscode.TextDocument,
  analysisCache: DocumentAnalysisCache,
): Promise<LineRange[]> {
  const merged = new Map<string, LineRange>();

  try {
    const nativeRanges = await vscode.commands.executeCommand<vscode.FoldingRange[]>(
      "vscode.executeFoldingRangeProvider",
      document.uri,
    );
    if (Array.isArray(nativeRanges)) {
      for (const r of nativeRanges) {
        if (r.end > r.start) {
          merged.set(`${r.start}:${r.end}`, { startLine: r.start, endLine: r.end });
        }
      }
    }
  } catch {
    // Ignore provider errors and fall back to local analysis / indentation.
  }

  const analysis = analysisCache.getAnalysis(document);
  for (const r of analysis.ranges) {
    if (r.endLine > r.startLine) {
      merged.set(`${r.startLine}:${r.endLine}`, { startLine: r.startLine, endLine: r.endLine });
    }
  }

  // Fallback indentation-based detection when no language server supplies ranges (e.g., plain text).
  if (merged.size === 0) {
    for (const r of computeIndentationRanges(document.getText().split(/\r?\n/))) {
      merged.set(`${r.startLine}:${r.endLine}`, r);
    }
  }

  return Array.from(merged.values());
}

async function fetchSymbolInfo(
  document: vscode.TextDocument,
  lines: readonly string[],
): Promise<SymbolInfoResult> {
  const namesByStartLine = new Map<number, string>();
  const blockRanges: LineRange[] = [];

  try {
    const symbols = await vscode.commands.executeCommand<
      Array<vscode.DocumentSymbol | vscode.SymbolInformation>
    >("vscode.executeDocumentSymbolProvider", document.uri);

    if (!Array.isArray(symbols)) {
      return { namesByStartLine, blockRanges };
    }

    const visit = (item: vscode.DocumentSymbol | vscode.SymbolInformation): void => {
      if ("range" in item) {
        const displayName = formatSymbolName(item);
        const selLine = item.selectionRange.start.line;
        const openBraceLine = findOpeningBraceLine(lines, selLine, item.range.end.line);
        const preferredStart = openBraceLine ?? selLine;

        for (const candidateLine of [item.range.start.line, selLine, preferredStart]) {
          if (!namesByStartLine.has(candidateLine)) {
            namesByStartLine.set(candidateLine, displayName);
          }
        }

        if (BLOCK_SYMBOL_KINDS.has(item.kind) && item.range.end.line > preferredStart) {
          blockRanges.push({ startLine: preferredStart, endLine: item.range.end.line });
        }

        for (const child of item.children) {
          visit(child);
        }
      } else if ("location" in item) {
        const startLine = item.location.range.start.line;
        const endLine = item.location.range.end.line;
        if (!namesByStartLine.has(startLine)) {
          namesByStartLine.set(startLine, item.name);
        }
        if (BLOCK_SYMBOL_KINDS.has(item.kind) && endLine > startLine) {
          blockRanges.push({ startLine, endLine });
        }
      }
    };

    for (const sym of symbols) {
      visit(sym);
    }
  } catch {
    // DocumentSymbolProvider is optional.
  }

  return { namesByStartLine, blockRanges };
}

function findOpeningBraceLine(
  lines: readonly string[],
  fromLine: number,
  maxLine: number,
): number | undefined {
  const limit = Math.min(maxLine, fromLine + 12, lines.length - 1);
  for (let i = fromLine; i <= limit; i += 1) {
    if (lines[i].includes("{")) {
      return i;
    }
  }
  return undefined;
}

function formatSymbolName(sym: vscode.DocumentSymbol): string {
  if (
    sym.kind === vscode.SymbolKind.Method ||
    sym.kind === vscode.SymbolKind.Function ||
    sym.kind === vscode.SymbolKind.Constructor
  ) {
    return sym.name.includes("(") ? sym.name : `${sym.name}()`;
  }
  return sym.name;
}

export function computeIndentationRanges(lines: readonly string[]): LineRange[] {
  const ranges: LineRange[] = [];
  const stack: Array<{ line: number; indent: number }> = [];

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      continue;
    }
    const indent = getIndent(lines[i]);
    while (stack.length > 0 && indent <= stack[stack.length - 1].indent) {
      const popped = stack.pop()!;
      const endLine = findLastNonEmptyLine(lines, i - 1);
      if (endLine > popped.line) {
        ranges.push({ startLine: popped.line, endLine });
      }
    }
    stack.push({ line: i, indent });
  }

  const lastLine = findLastNonEmptyLine(lines, lines.length - 1);
  while (stack.length > 0) {
    const popped = stack.pop()!;
    if (lastLine > popped.line) {
      ranges.push({ startLine: popped.line, endLine: lastLine });
    }
  }

  return ranges;
}

function getIndent(line: string): number {
  let n = 0;
  while (n < line.length && (line[n] === " " || line[n] === "\t")) {
    n += line[n] === "\t" ? 4 : 1;
  }
  return n;
}

function findLastNonEmptyLine(lines: readonly string[], from: number): number {
  for (let i = from; i >= 0; i -= 1) {
    if (lines[i].trim() !== "") {
      return i;
    }
  }
  return 0;
}
