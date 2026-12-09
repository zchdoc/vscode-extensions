import * as vscode from "vscode";
import {
  BottomFoldMode,
  BottomFoldPosition,
  BottomFoldSvgPlacement,
  DEFAULT_CONFIG,
  JetFoldConfig,
} from "../core/types";

export class ConfigManager implements vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<JetFoldConfig>();
  readonly onDidChange = this.emitter.event;

  private readonly listener: vscode.Disposable;
  private current: JetFoldConfig;

  constructor() {
    this.current = readConfig();
    this.listener = vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("jetfold")) {
        this.current = readConfig();
        this.emitter.fire(this.current);
      }
    });
  }

  get config(): JetFoldConfig {
    return this.current;
  }

  dispose(): void {
    this.listener.dispose();
    this.emitter.dispose();
  }
}

export function readConfig(): JetFoldConfig {
  const cfg = vscode.workspace.getConfiguration("jetfold");

  return {
    enabled: cfg.get<boolean>("enabled", DEFAULT_CONFIG.enabled),
    autoFoldOnOpen: cfg.get<boolean>("autoFoldOnOpen", DEFAULT_CONFIG.autoFoldOnOpen),
    protectCursorOnAutoFold: cfg.get<boolean>(
      "protectCursorOnAutoFold",
      DEFAULT_CONFIG.protectCursorOnAutoFold,
    ),
    maxFileLines: cfg.get<number>("maxFileLines", DEFAULT_CONFIG.maxFileLines),
    excludePatterns: cfg.get<string[]>("excludePatterns", DEFAULT_CONFIG.excludePatterns),
    bottomFold: {
      mode: cfg.get<BottomFoldMode>("bottomFold.mode", DEFAULT_CONFIG.bottomFold.mode),
      position: cfg.get<BottomFoldPosition>(
        "bottomFold.position",
        DEFAULT_CONFIG.bottomFold.position,
      ),
      minLines: cfg.get<number>("bottomFold.minLines", DEFAULT_CONFIG.bottomFold.minLines),
      revealHeaderAfterFold: cfg.get<boolean>(
        "bottomFold.revealHeaderAfterFold",
        DEFAULT_CONFIG.bottomFold.revealHeaderAfterFold,
      ),
      showArrow: cfg.get<boolean>("bottomFold.showArrow", DEFAULT_CONFIG.bottomFold.showArrow),
      showLabel: cfg.get<boolean>("bottomFold.showLabel", DEFAULT_CONFIG.bottomFold.showLabel),
      showLineCount: cfg.get<boolean>(
        "bottomFold.showLineCount",
        DEFAULT_CONFIG.bottomFold.showLineCount,
      ),
      arrowIcon: cfg.get<string>("bottomFold.arrowIcon", DEFAULT_CONFIG.bottomFold.arrowIcon),
      customArrowText: cfg.get<string>(
        "bottomFold.customArrowText",
        DEFAULT_CONFIG.bottomFold.customArrowText,
      ),
      customSvg: cfg.get<string>("bottomFold.customSvg", DEFAULT_CONFIG.bottomFold.customSvg),
      customSvgPlacement: cfg.get<BottomFoldSvgPlacement>(
        "bottomFold.customSvgPlacement",
        DEFAULT_CONFIG.bottomFold.customSvgPlacement,
      ),
      hover: {
        showIcon: cfg.get<boolean>(
          "bottomFold.hover.showIcon",
          DEFAULT_CONFIG.bottomFold.hover.showIcon,
        ),
        useCustomSvg: cfg.get<boolean>(
          "bottomFold.hover.useCustomSvg",
          DEFAULT_CONFIG.bottomFold.hover.useCustomSvg,
        ),
        showActionText: cfg.get<boolean>(
          "bottomFold.hover.showActionText",
          DEFAULT_CONFIG.bottomFold.hover.showActionText,
        ),
        showLabel: cfg.get<boolean>(
          "bottomFold.hover.showLabel",
          DEFAULT_CONFIG.bottomFold.hover.showLabel,
        ),
        showLineCount: cfg.get<boolean>(
          "bottomFold.hover.showLineCount",
          DEFAULT_CONFIG.bottomFold.hover.showLineCount,
        ),
        showLineRange: cfg.get<boolean>(
          "bottomFold.hover.showLineRange",
          DEFAULT_CONFIG.bottomFold.hover.showLineRange,
        ),
      },
    },
    general: {
      fileHeader: cfg.get<boolean>("general.fileHeader", DEFAULT_CONFIG.general.fileHeader),
      imports: cfg.get<boolean>("general.imports", DEFAULT_CONFIG.general.imports),
      documentationComments: cfg.get<boolean>(
        "general.documentationComments",
        DEFAULT_CONFIG.general.documentationComments,
      ),
      methodBodies: cfg.get<boolean>("general.methodBodies", DEFAULT_CONFIG.general.methodBodies),
      customFoldingRegions: cfg.get<boolean>(
        "general.customFoldingRegions",
        DEFAULT_CONFIG.general.customFoldingRegions,
      ),
      multilineComments: cfg.get<boolean>(
        "general.multilineComments",
        DEFAULT_CONFIG.general.multilineComments,
      ),
      endOfLineCommentsSequence: cfg.get<boolean>(
        "general.endOfLineCommentsSequence",
        DEFAULT_CONFIG.general.endOfLineCommentsSequence,
      ),
    },
    java: {
      oneLineMethods: cfg.get<boolean>("java.oneLineMethods", DEFAULT_CONFIG.java.oneLineMethods),
      simplePropertyAccessors: cfg.get<boolean>(
        "java.simplePropertyAccessors",
        DEFAULT_CONFIG.java.simplePropertyAccessors,
      ),
      innerClasses: cfg.get<boolean>("java.innerClasses", DEFAULT_CONFIG.java.innerClasses),
      anonymousClasses: cfg.get<boolean>(
        "java.anonymousClasses",
        DEFAULT_CONFIG.java.anonymousClasses,
      ),
      annotations: cfg.get<boolean>("java.annotations", DEFAULT_CONFIG.java.annotations),
      jpaQueries: cfg.get<boolean>("java.jpaQueries", DEFAULT_CONFIG.java.jpaQueries),
    },
    json: {
      showKeyCount: cfg.get<boolean>("json.showKeyCount", DEFAULT_CONFIG.json.showKeyCount),
      showFirstKey: cfg.get<boolean>("json.showFirstKey", DEFAULT_CONFIG.json.showFirstKey),
      preferredSummaryKeys: cfg.get<string[]>(
        "json.preferredSummaryKeys",
        DEFAULT_CONFIG.json.preferredSummaryKeys,
      ),
    },
    markdown: {
      collapseFrontMatter: cfg.get<boolean>(
        "markdown.collapseFrontMatter",
        DEFAULT_CONFIG.markdown.collapseFrontMatter,
      ),
      collapseTables: cfg.get<boolean>(
        "markdown.collapseTables",
        DEFAULT_CONFIG.markdown.collapseTables,
      ),
      collapseCodeFences: cfg.get<boolean>(
        "markdown.collapseCodeFences",
        DEFAULT_CONFIG.markdown.collapseCodeFences,
      ),
      collapseToc: cfg.get<boolean>("markdown.collapseToc", DEFAULT_CONFIG.markdown.collapseToc),
    },
    yaml: {
      limitFoldedLength: cfg.get<number>(
        "yaml.limitFoldedLength",
        DEFAULT_CONFIG.yaml.limitFoldedLength,
      ),
    },
    kubernetes: {
      envVar: cfg.get<boolean>("kubernetes.envVar", DEFAULT_CONFIG.kubernetes.envVar),
      execAction: cfg.get<boolean>("kubernetes.execAction", DEFAULT_CONFIG.kubernetes.execAction),
    },
    summary: {
      enabled: cfg.get<boolean>("summary.enabled", DEFAULT_CONFIG.summary.enabled),
      showLineCountFallback: cfg.get<boolean>(
        "summary.showLineCountFallback",
        DEFAULT_CONFIG.summary.showLineCountFallback,
      ),
    },
    inline: {
      enabled: cfg.get<boolean>("inline.enabled", DEFAULT_CONFIG.inline.enabled),
      dataUris: cfg.get<boolean>("inline.dataUris", DEFAULT_CONFIG.inline.dataUris),
      markdownLinks: cfg.get<boolean>("inline.markdownLinks", DEFAULT_CONFIG.inline.markdownLinks),
      htmlStyleAttribute: cfg.get<boolean>(
        "inline.htmlStyleAttribute",
        DEFAULT_CONFIG.inline.htmlStyleAttribute,
      ),
      minLength: cfg.get<number>("inline.minLength", DEFAULT_CONFIG.inline.minLength),
    },
  };
}
