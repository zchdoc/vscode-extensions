export type BottomFoldMode = "codelens" | "inlayHint" | "both" | "hoverOnly" | "off";

export type FoldCategory =
  | "fileHeader"
  | "imports"
  | "docComment"
  | "multilineComment"
  | "lineCommentSequence"
  | "customRegion"
  | "methodBody"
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
  lineCount: number;
  label: string;
}

export interface JetFoldConfig {
  enabled: boolean;
  autoFoldOnOpen: boolean;
  protectCursorOnAutoFold: boolean;
  maxFileLines: number;
  excludePatterns: string[];
  bottomFold: {
    mode: BottomFoldMode;
    minLines: number;
    revealHeaderAfterFold: boolean;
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
  autoFoldOnOpen: true,
  protectCursorOnAutoFold: true,
  maxFileLines: 20000,
  excludePatterns: ["**/node_modules/**", "**/dist/**", "**/out/**", "**/*.min.*"],
  bottomFold: {
    mode: "codelens",
    minLines: 6,
    revealHeaderAfterFold: true,
  },
  general: {
    fileHeader: true,
    imports: true,
    documentationComments: false,
    methodBodies: false,
    customFoldingRegions: false,
    multilineComments: false,
    endOfLineCommentsSequence: false,
  },
  java: {
    oneLineMethods: true,
    simplePropertyAccessors: false,
    innerClasses: false,
    anonymousClasses: false,
    annotations: false,
    jpaQueries: true,
  },
  json: {
    showKeyCount: true,
    showFirstKey: false,
    preferredSummaryKeys: ["id", "name", "title"],
  },
  markdown: {
    collapseFrontMatter: true,
    collapseTables: false,
    collapseCodeFences: false,
    collapseToc: true,
  },
  yaml: {
    limitFoldedLength: 20,
  },
  kubernetes: {
    envVar: true,
    execAction: true,
  },
  summary: {
    enabled: true,
    showLineCountFallback: true,
  },
  inline: {
    enabled: true,
    dataUris: true,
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
