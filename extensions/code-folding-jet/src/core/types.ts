export type BottomFoldMode = "codelens" | "inlayHint" | "both" | "hoverOnly" | "off";

export type BottomFoldPosition = "above" | "below";

export type BottomFoldSvgPlacement = "afterBrace" | "gutter" | "off";

export type FoldCategory =
  | "fileHeader"
  | "imports"
  | "docComment"
  | "multilineComment"
  | "lineCommentSequence"
  | "customRegion"
  | "methodBody"
  | "braceBlock"
  | "javaOneLineMethod"
  | "javaSimpleAccessor"
  | "javaInnerClass"
  | "javaAnonymousClass"
  | "javaAnnotation"
  | "jpaQuery"
  | "jsonObject"
  | "jsonArray"
  | "markdownFrontMatter"
  | "markdownTable"
  | "markdownCodeFence"
  | "markdownToc"
  | "yamlEnvVar"
  | "yamlExecAction";

export type NativeFoldingKind = "comment" | "imports" | "region";

export interface DetectedRange {
  startLine: number;
  endLine: number;
  category: FoldCategory;
  /** Emit from JetFold's FoldingRangeProvider when native providers typically omit it. */
  provideRange?: boolean;
  kind?: NativeFoldingKind;
  label?: string;
  summary?: string;
}

export interface InlineFoldItem {
  line: number;
  startChar: number;
  endChar: number;
  placeholder: string;
  kind: "dataUri" | "markdownLink" | "htmlStyle";
}

export interface DocumentAnalysis {
  ranges: DetectedRange[];
  inlineItems: InlineFoldItem[];
  summariesByStartLine: Map<number, string>;
}

export interface LineRange {
  startLine: number;
  endLine: number;
}

export interface BottomFoldTarget {
  startLine: number;
  endLine: number;
  closingLine: number;
  codeLensLine: number;
  /** Extra non-breaking spaces needed to horizontally align a "below" CodeLens with closingLine's indent. */
  indentPadCount: number;
  lineCount: number;
  label: string;
}

export interface BottomFoldDisplayOptions {
  showArrow: boolean;
  showLabel: boolean;
  showLineCount: boolean;
  arrowIcon: string;
  customArrowText: string;
}

export interface BottomFoldHoverOptions {
  showIcon: boolean;
  useCustomSvg: boolean;
  showActionText: boolean;
  showLabel: boolean;
  showLineCount: boolean;
  showLineRange: boolean;
}

export interface JetFoldConfig {
  enabled: boolean;
  autoFoldOnOpen: boolean;
  protectCursorOnAutoFold: boolean;
  maxFileLines: number;
  excludePatterns: string[];
  bottomFold: {
    mode: BottomFoldMode;
    position: BottomFoldPosition;
    minLines: number;
    revealHeaderAfterFold: boolean;
    showArrow: boolean;
    showLabel: boolean;
    showLineCount: boolean;
    arrowIcon: string;
    customArrowText: string;
    customSvg: string;
    customSvgPlacement: BottomFoldSvgPlacement;
    hover: BottomFoldHoverOptions;
  };
  general: {
    fileHeader: boolean;
    imports: boolean;
    documentationComments: boolean;
    methodBodies: boolean;
    customFoldingRegions: boolean;
    multilineComments: boolean;
    endOfLineCommentsSequence: boolean;
  };
  java: {
    oneLineMethods: boolean;
    simplePropertyAccessors: boolean;
    innerClasses: boolean;
    anonymousClasses: boolean;
    annotations: boolean;
    jpaQueries: boolean;
  };
  json: {
    showKeyCount: boolean;
    showFirstKey: boolean;
    preferredSummaryKeys: string[];
  };
  markdown: {
    collapseFrontMatter: boolean;
    collapseTables: boolean;
    collapseCodeFences: boolean;
    collapseToc: boolean;
  };
  yaml: {
    limitFoldedLength: number;
  };
  kubernetes: {
    envVar: boolean;
    execAction: boolean;
  };
  summary: {
    enabled: boolean;
    showLineCountFallback: boolean;
  };
  inline: {
    enabled: boolean;
    dataUris: boolean;
    markdownLinks: boolean;
    htmlStyleAttribute: boolean;
    minLength: number;
  };
}

export const DEFAULT_CONFIG: JetFoldConfig = {
  enabled: true,
  autoFoldOnOpen: false,
  protectCursorOnAutoFold: true,
  maxFileLines: 20000,
  excludePatterns: ["**/node_modules/**", "**/dist/**", "**/out/**", "**/*.min.*"],
  bottomFold: {
    mode: "codelens",
    position: "below",
    minLines: 2,
    revealHeaderAfterFold: true,
    showArrow: true,
    showLabel: false,
    showLineCount: true,
    arrowIcon: "$(fold-up)",
    customArrowText: "⌃",
    customSvg: "",
    customSvgPlacement: "afterBrace",
    hover: {
      showIcon: true,
      useCustomSvg: true,
      showActionText: false,
      showLabel: false,
      showLineCount: true,
      showLineRange: false,
    },
  },
  general: {
    fileHeader: false,
    imports: false,
    documentationComments: false,
    methodBodies: false,
    customFoldingRegions: false,
    multilineComments: false,
    endOfLineCommentsSequence: false,
  },
  java: {
    oneLineMethods: false,
    simplePropertyAccessors: false,
    innerClasses: false,
    anonymousClasses: false,
    annotations: false,
    jpaQueries: false,
  },
  json: {
    showKeyCount: true,
    showFirstKey: false,
    preferredSummaryKeys: ["id", "name", "title"],
  },
  markdown: {
    collapseFrontMatter: false,
    collapseTables: false,
    collapseCodeFences: false,
    collapseToc: false,
  },
  yaml: {
    limitFoldedLength: 20,
  },
  kubernetes: {
    envVar: false,
    execAction: false,
  },
  summary: {
    enabled: true,
    showLineCountFallback: true,
  },
  inline: {
    enabled: false,
    dataUris: false,
    markdownLinks: false,
    htmlStyleAttribute: false,
    minLength: 28,
  },
};

export function truncateText(value: string, maxLength: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) {
    return clean;
  }
  if (maxLength <= 1) {
    return "…";
  }
  return `${clean.slice(0, maxLength - 1)}…`;
}
