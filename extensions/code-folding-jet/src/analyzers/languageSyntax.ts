import { DynamicLanguageSyntax, resolveCanonicalLanguageId } from "./languageFamily";

export interface LanguageCommentSyntax {
  lineComment?: string;
  lineCommentRegex?: RegExp;
  docLineComment?: string;
  blockStart?: string;
  blockEnd?: string;
  docBlockStart?: string;
  powershellHelpComments?: boolean;
  pythonDocstrings?: boolean;
  htmlComments?: boolean;
  importRegex?: RegExp;
  goImportBlock?: boolean;
  customMarkerStart?: RegExp;
  customMarkerEnd?: RegExp;
}

const C_STYLE_LANGUAGES = new Set([
  "java",
  "javascript",
  "typescript",
  "javascriptreact",
  "typescriptreact",
  "go",
  "rust",
  "c",
  "cpp",
  "csharp",
  "kotlin",
  "swift",
  "php",
  "dart",
  "css",
  "scss",
  "less",
  "jsonc",
]);

const HASH_STYLE_LANGUAGES = new Set([
  "python",
  "yaml",
  "shellscript",
  "dockerfile",
  "toml",
  "ruby",
  "perl",
  "r",
  "makefile",
  "ini",
  "properties",
]);

const MARKUP_LANGUAGES = new Set(["xml", "html", "vue", "svelte", "markdown", "svg"]);

export function getLanguageSyntax(
  languageId: string,
  dynamicSyntax?: DynamicLanguageSyntax,
): LanguageCommentSyntax {
  const id = resolveCanonicalLanguageId(languageId);
  const dynamicMarkers = compileDynamicMarkers(dynamicSyntax);

  if (id === "powershell") {
    return {
      lineComment: "#",
      blockStart: "<#",
      blockEnd: "#>",
      powershellHelpComments: true,
      importRegex: /^(?:using\s+(?:module|namespace|assembly)\s+\S+|Import-Module\s+\S+)/i,
      ...dynamicMarkers,
    };
  }

  if (id === "bat") {
    return {
      lineCommentRegex: /^(?:::|rem(?:\s|$))/i,
      ...dynamicMarkers,
    };
  }

  if (id === "shellscript") {
    return {
      lineComment: "#",
      importRegex: /^(?:source|\.)\s+\S+/,
      ...dynamicMarkers,
    };
  }

  if (id === "lua") {
    return {
      lineComment: "--",
      blockStart: "--[[",
      blockEnd: "]]",
      ...dynamicMarkers,
    };
  }

  if (id === "vue") {
    return {
      lineComment: "//",
      blockStart: "/*",
      blockEnd: "*/",
      docBlockStart: "/**",
      htmlComments: true,
      importRegex: /^(?:import\s+|export\s+.*\s+from\s+|const\s+.*=\s*require\s*\()/,
      ...dynamicMarkers,
    };
  }

  if (id === "sql" || id === "mysql" || id === "postgres" || id === "plsql") {
    return {
      lineComment: "--",
      blockStart: "/*",
      blockEnd: "*/",
      docBlockStart: "/**",
      ...dynamicMarkers,
    };
  }

  if (id === "python") {
    return {
      lineComment: "#",
      pythonDocstrings: true,
      importRegex: /^(?:import\s+\S+|from\s+\S+\s+import\s+)/,
      ...dynamicMarkers,
    };
  }

  if (HASH_STYLE_LANGUAGES.has(id)) {
    return {
      lineComment: "#",
      blockStart: dynamicSyntax?.blockComment?.[0],
      blockEnd: dynamicSyntax?.blockComment?.[1],
      ...dynamicMarkers,
    };
  }

  if (MARKUP_LANGUAGES.has(id)) {
    return {
      htmlComments: true,
      ...dynamicMarkers,
    };
  }

  if (C_STYLE_LANGUAGES.has(id)) {
    let importRegex: RegExp | undefined;
    let docLineComment: string | undefined;
    let goImportBlock = false;

    if (id === "java" || id === "kotlin") {
      importRegex = /^import\s+(?:static\s+)?[A-Za-z0-9_.*]+/;
    } else if (
      id === "javascript" ||
      id === "typescript" ||
      id === "javascriptreact" ||
      id === "typescriptreact"
    ) {
      importRegex = /^(?:import\s+(?:type\s+)?[\s\S]*|const\s+[\w{},\s]+\s*=\s*require\s*\()/;
    } else if (id === "go") {
      importRegex = /^import\s+(?:"[^"]+"|[A-Za-z0-9_.]+\s+"[^"]+")/;
      goImportBlock = true;
    } else if (id === "rust") {
      importRegex = /^(?:pub(?:\([^)]*\))?\s+)?use\s+/;
      docLineComment = "///";
    } else if (id === "csharp") {
      importRegex = /^(?:global\s+)?using\s+(?:static\s+)?[A-Za-z0-9_.=\s]+;/;
      docLineComment = "///";
    } else if (id === "c" || id === "cpp") {
      importRegex = /^#\s*include\s+[<"]/;
      docLineComment = "///";
    } else if (id === "php") {
      importRegex = /^use\s+[A-Za-z0-9_\\]+/;
    }

    return {
      lineComment: "//",
      docLineComment,
      blockStart: "/*",
      blockEnd: "*/",
      docBlockStart: "/**",
      importRegex,
      goImportBlock,
      ...dynamicMarkers,
    };
  }

  // Dynamic fallback from VS Code's installed extension `language-configuration.json`
  if (dynamicSyntax) {
    const isHtmlBlock =
      dynamicSyntax.blockComment?.[0] === "<!--" && dynamicSyntax.blockComment?.[1] === "-->";
    return {
      lineComment: dynamicSyntax.lineComment,
      blockStart: isHtmlBlock ? undefined : dynamicSyntax.blockComment?.[0],
      blockEnd: isHtmlBlock ? undefined : dynamicSyntax.blockComment?.[1],
      docBlockStart: dynamicSyntax.blockComment?.[0] === "/*" ? "/**" : undefined,
      htmlComments: isHtmlBlock || undefined,
      ...dynamicMarkers,
    };
  }

  if (id === "plaintext") {
    return {};
  }

  return {
    lineComment: "//",
    blockStart: "/*",
    blockEnd: "*/",
    docBlockStart: "/**",
  };
}

function compileDynamicMarkers(
  dynamicSyntax?: DynamicLanguageSyntax,
): Pick<LanguageCommentSyntax, "customMarkerStart" | "customMarkerEnd"> {
  const startRaw = dynamicSyntax?.foldingMarkers?.start;
  const endRaw = dynamicSyntax?.foldingMarkers?.end;
  if (!startRaw || !endRaw) {
    return {};
  }
  try {
    return {
      customMarkerStart: new RegExp(startRaw),
      customMarkerEnd: new RegExp(endRaw),
    };
  } catch {
    return {};
  }
}
