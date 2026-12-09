import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import {
  describeFoldingStrategy,
  DynamicLanguageSyntax,
  parseLanguageConfigurationJsonc,
  resolveCanonicalLanguageId,
} from "../analyzers/languageFamily";

export interface InstalledLanguageEntry {
  id: string;
  displayName: string;
  configPaths: string[];
}

interface OverrideRecord {
  overrideLanguageId: string;
  originalLanguageId: string;
}

interface PackageLanguageContribution {
  id?: string;
  aliases?: string[];
  configuration?: string;
}

/**
 * Discovers installed VS Code language metadata & `language-configuration.json` syntax rules lazily,
 * tracks VS Code bottom-right `document.languageId` switches, and manages per-document folding overrides.
 */
export class LanguageRegistry implements vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<vscode.Uri | undefined>();
  readonly onDidChange = this.emitter.event;

  private indexedLanguages: Map<string, InstalledLanguageEntry> | undefined;
  private readonly parsedSyntaxCache = new Map<string, DynamicLanguageSyntax | null>();
  private readonly overrides = new Map<string, OverrideRecord>();
  private readonly lastSeenDocLanguage = new Map<string, string>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor() {
    this.disposables.push(
      this.emitter,
      vscode.extensions.onDidChange(() => {
        this.indexedLanguages = undefined;
        this.parsedSyntaxCache.clear();
        this.emitter.fire(undefined);
      }),
      vscode.workspace.onDidOpenTextDocument((doc) => {
        const key = doc.uri.toString();
        const prevLang = this.lastSeenDocLanguage.get(key);
        this.lastSeenDocLanguage.set(key, doc.languageId);

        // If user switched language mode via VS Code's bottom-right status bar, clear stale override
        const existingOverride = this.overrides.get(key);
        if (existingOverride && existingOverride.originalLanguageId !== doc.languageId) {
          this.overrides.delete(key);
        }

        if (prevLang !== undefined && prevLang !== doc.languageId) {
          this.emitter.fire(doc.uri);
        }
      }),
    );
  }

  /**
   * Effective language ID used by JetFold for `document`:
   * manual per-document override if set, otherwise VS Code's detected `document.languageId`.
   */
  getEffectiveLanguageId(document: vscode.TextDocument): string {
    const key = document.uri.toString();
    this.lastSeenDocLanguage.set(key, document.languageId);
    return this.overrides.get(key)?.overrideLanguageId ?? document.languageId;
  }

  getOverride(uri: vscode.Uri): string | undefined {
    return this.overrides.get(uri.toString())?.overrideLanguageId;
  }

  hasOverride(uri: vscode.Uri): boolean {
    return this.overrides.has(uri.toString());
  }

  setOverride(document: vscode.TextDocument, overrideLanguageId: string | undefined): void {
    const key = document.uri.toString();
    if (!overrideLanguageId) {
      if (this.overrides.delete(key)) {
        this.emitter.fire(document.uri);
      }
      return;
    }
    this.overrides.set(key, {
      overrideLanguageId,
      originalLanguageId: document.languageId,
    });
    this.emitter.fire(document.uri);
  }

  getDisplayName(languageId: string): string {
    const index = this.ensureIndexed();
    const entry = index.get(languageId.toLowerCase());
    return entry?.displayName ?? languageId;
  }

  getInstalledLanguages(): InstalledLanguageEntry[] {
    const index = this.ensureIndexed();
    return Array.from(index.values()).sort((a, b) =>
      a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }),
    );
  }

  /**
   * Lazily read and merge `language-configuration.json` for `languageId` (or its canonical family).
   */
  getDynamicSyntax(languageId: string): DynamicLanguageSyntax | undefined {
    const key = (languageId || "plaintext").toLowerCase();
    if (this.parsedSyntaxCache.has(key)) {
      return this.parsedSyntaxCache.get(key) ?? undefined;
    }

    const index = this.ensureIndexed();
    const entry = index.get(key) ?? index.get(resolveCanonicalLanguageId(key));
    if (!entry || entry.configPaths.length === 0) {
      this.parsedSyntaxCache.set(key, null);
      return undefined;
    }

    let merged: DynamicLanguageSyntax | undefined;
    for (const cfgPath of entry.configPaths) {
      try {
        if (!fs.existsSync(cfgPath)) {
          continue;
        }
        const raw = fs.readFileSync(cfgPath, "utf8");
        const parsed = parseLanguageConfigurationJsonc(raw, entry.id, entry.displayName);
        if (!parsed) {
          continue;
        }
        if (!merged) {
          merged = { ...parsed };
        } else {
          merged.lineComment = merged.lineComment ?? parsed.lineComment;
          merged.blockComment = merged.blockComment ?? parsed.blockComment;
          merged.hasBraces = Boolean(merged.hasBraces || parsed.hasBraces);
          merged.hasBrackets = Boolean(merged.hasBrackets || parsed.hasBrackets);
          merged.hasParens = Boolean(merged.hasParens || parsed.hasParens);
          merged.foldingMarkers = merged.foldingMarkers ?? parsed.foldingMarkers;
          merged.offSide = merged.offSide ?? parsed.offSide;
        }
      } catch {
        // Ignore malformed extension language configuration files
      }
    }

    this.parsedSyntaxCache.set(key, merged ?? null);
    return merged;
  }

  describeDocumentStrategy(document: vscode.TextDocument): {
    detectedId: string;
    detectedName: string;
    effectiveId: string;
    effectiveName: string;
    isOverridden: boolean;
    strategySummary: string;
  } {
    const detectedId = document.languageId;
    const detectedName = this.getDisplayName(detectedId);
    const overrideId = this.getOverride(document.uri);
    const effectiveId = overrideId ?? detectedId;
    const effectiveName = this.getDisplayName(effectiveId);
    const dynamicSyntax = this.getDynamicSyntax(effectiveId);
    const strategySummary = describeFoldingStrategy(effectiveId, dynamicSyntax);

    return {
      detectedId,
      detectedName,
      effectiveId,
      effectiveName,
      isOverridden: Boolean(overrideId),
      strategySummary,
    };
  }

  private ensureIndexed(): Map<string, InstalledLanguageEntry> {
    if (this.indexedLanguages) {
      return this.indexedLanguages;
    }

    const map = new Map<string, InstalledLanguageEntry>();
    for (const ext of vscode.extensions.all) {
      const contributes = (ext.packageJSON as { contributes?: { languages?: unknown } } | undefined)
        ?.contributes;
      const languages = contributes?.languages;
      if (!Array.isArray(languages)) {
        continue;
      }

      for (const rawLang of languages as PackageLanguageContribution[]) {
        if (!rawLang || typeof rawLang.id !== "string" || !rawLang.id.trim()) {
          continue;
        }
        const rawId = rawLang.id.trim();
        const normId = rawId.toLowerCase();
        const alias =
          Array.isArray(rawLang.aliases) &&
          typeof rawLang.aliases[0] === "string" &&
          rawLang.aliases[0].trim()
            ? rawLang.aliases[0].trim()
            : undefined;
        const cfgPath =
          typeof rawLang.configuration === "string" && rawLang.configuration.trim()
            ? path.resolve(ext.extensionPath, rawLang.configuration)
            : undefined;

        const existing = map.get(normId);
        if (!existing) {
          map.set(normId, {
            id: rawId,
            displayName: alias ?? rawId,
            configPaths: cfgPath ? [cfgPath] : [],
          });
        } else {
          if (alias && existing.displayName === existing.id) {
            existing.displayName = alias;
          }
          if (cfgPath && !existing.configPaths.includes(cfgPath)) {
            existing.configPaths.push(cfgPath);
          }
        }
      }
    }

    this.indexedLanguages = map;
    return map;
  }

  dispose(): void {
    this.overrides.clear();
    this.lastSeenDocLanguage.clear();
    this.parsedSyntaxCache.clear();
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
