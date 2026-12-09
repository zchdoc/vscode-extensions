import { DetectedRange, DocumentAnalysis, JetFoldConfig } from "../core/types";
import { analyzeBat } from "./batAnalyzer";
import { analyzeBraceBlocks } from "./braceBlockAnalyzer";
import { analyzeGeneral } from "./generalAnalyzer";
import { analyzeInlineFolds } from "./inlineAnalyzer";
import { analyzeJava } from "./javaAnalyzer";
import { analyzeJson } from "./jsonAnalyzer";
import { DynamicLanguageSyntax, resolveCanonicalLanguageId } from "./languageFamily";
import { analyzeMarkdown } from "./markdownAnalyzer";
import { analyzeYamlK8s } from "./yamlK8sAnalyzer";

/**
 * Pure document analysis entry point combining universal, family-mapped,
 * and dynamically discovered VS Code language-configuration analyzers.
 */
export function analyzeDocumentText(
  source: string,
  languageId: string,
  config: JetFoldConfig,
  dynamicSyntax?: DynamicLanguageSyntax,
): DocumentAnalysis {
  const lines = source.split(/\r?\n/);
  const lang = resolveCanonicalLanguageId(languageId);
  const ranges: DetectedRange[] = [];

  // Universal cross-language rules (file header, comments, imports, <editor-fold>, #region, dynamic markers)
  if (lang !== "json") {
    ranges.push(...analyzeGeneral(lines, lang, dynamicSyntax));
  }

  // Brace-delimited blocks (supports known brace families + any installed extension declaring `{}` brackets)
  ranges.push(...analyzeBraceBlocks(source, lang, dynamicSyntax));

  // Language-specific analyzers (automatically covers mapped families like dockercompose->yaml, snippets->jsonc, mdx->markdown)
  if (lang === "java") {
    ranges.push(...analyzeJava(source, lines));
  } else if (lang === "json" || lang === "jsonc") {
    ranges.push(...analyzeJson(source, config.json));
  } else if (lang === "markdown") {
    ranges.push(...analyzeMarkdown(lines));
  } else if (lang === "yaml") {
    ranges.push(...analyzeYamlK8s(lines, config.yaml.limitFoldedLength));
  } else if (lang === "bat") {
    ranges.push(...analyzeBat(lines));
  }

  // Build startLine -> summary map (prefer specialized semantic summaries)
  const summariesByStartLine = new Map<number, string>();
  for (const r of ranges) {
    if (r.summary) {
      if (!summariesByStartLine.has(r.startLine) || isHigherPrioritySummary(r.category)) {
        summariesByStartLine.set(r.startLine, r.summary);
      }
    }
  }

  const inlineItems = analyzeInlineFolds(lines, lang, config.inline);

  return {
    ranges,
    inlineItems,
    summariesByStartLine,
  };
}

function isHigherPrioritySummary(category: DetectedRange["category"]): boolean {
  return (
    category === "jsonObject" ||
    category === "jsonArray" ||
    category === "javaSimpleAccessor" ||
    category === "javaOneLineMethod" ||
    category === "customRegion" ||
    category === "yamlEnvVar" ||
    category === "yamlExecAction"
  );
}

/**
 * Filter detected ranges according to enabled "Fold by default" configuration rules.
 */
export function selectAutoFoldRanges(
  ranges: readonly DetectedRange[],
  config: JetFoldConfig,
): DetectedRange[] {
  return ranges.filter((r) => isCategoryAutoFoldEnabled(r.category, config));
}

export function isCategoryAutoFoldEnabled(
  category: DetectedRange["category"],
  config: JetFoldConfig,
): boolean {
  switch (category) {
    case "fileHeader":
      return config.general.fileHeader;
    case "imports":
      return config.general.imports;
    case "docComment":
      return config.general.documentationComments;
    case "methodBody":
      return config.general.methodBodies;
    case "customRegion":
      return config.general.customFoldingRegions;
    case "multilineComment":
      return config.general.multilineComments;
    case "lineCommentSequence":
      return config.general.endOfLineCommentsSequence;
    case "javaOneLineMethod":
      return config.java.oneLineMethods;
    case "javaSimpleAccessor":
      return config.java.simplePropertyAccessors;
    case "javaInnerClass":
      return config.java.innerClasses;
    case "javaAnonymousClass":
      return config.java.anonymousClasses;
    case "javaAnnotation":
      return config.java.annotations;
    case "jpaQuery":
      return config.java.jpaQueries;
    case "markdownFrontMatter":
      return config.markdown.collapseFrontMatter;
    case "markdownTable":
      return config.markdown.collapseTables;
    case "markdownCodeFence":
      return config.markdown.collapseCodeFences;
    case "markdownToc":
      return config.markdown.collapseToc;
    case "yamlEnvVar":
      return config.kubernetes.envVar;
    case "yamlExecAction":
      return config.kubernetes.execAction;
    case "braceBlock":
    case "jsonObject":
    case "jsonArray":
      return false;
  }
}
