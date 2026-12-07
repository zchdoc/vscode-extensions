export interface LanguageCommentSyntax {
  lineComment?: string;
  docLineComment?: string;
  blockStart?: string;
  blockEnd?: string;
  docBlockStart?: string;
  pythonDocstrings?: boolean;
  htmlComments?: boolean;
  importRegex?: RegExp;
  goImportBlock?: boolean;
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
  "yml",
  "shellscript",
  "dockerfile",
  "toml",
  "ruby",
  "perl",
  "r",
  "makefile",
]);

const MARKUP_LANGUAGES = new Set(["xml", "html", "vue", "svelte", "markdown", "svg"]);

export function getLanguageSyntax(languageId: string): LanguageCommentSyntax {
  const id = languageId.toLowerCase();

  if (id === "vue") {
    return {
      lineComment: "//",
      blockStart: "/*",
      blockEnd: "*/",
      docBlockStart: "/**",
      htmlComments: true,
      importRegex: /^(?:import\s+|export\s+.*\s+from\s+|const\s+.*=\s*require\s*\()/,
    };
  }

  if (id === "sql" || id === "mysql" || id === "postgres" || id === "plsql") {
    return {
      lineComment: "--",
      blockStart: "/*",
      blockEnd: "*/",
      docBlockStart: "/**",
    };
  }

  if (id === "python") {
    return {
      lineComment: "#",
      pythonDocstrings: true,
      importRegex: /^(?:import\s+\S+|from\s+\S+\s+import\s+)/,
    };
  }

  if (HASH_STYLE_LANGUAGES.has(id)) {
    return {
      lineComment: "#",
    };
  }

  if (MARKUP_LANGUAGES.has(id)) {
    return {
      htmlComments: true,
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
    };
  }

  return {
    lineComment: "//",
    blockStart: "/*",
    blockEnd: "*/",
    docBlockStart: "/**",
  };
}
