/**
 * Pure language-family mapping and VS Code `language-configuration.json` (JSONC) parser.
 * Zero `vscode` runtime dependency so all analyzers remain pure and unit-testable.
 */

export interface DynamicFoldingMarkers {
  start?: string;
  end?: string;
}

export interface DynamicLanguageSyntax {
  id: string;
  displayName?: string;
  lineComment?: string;
  blockComment?: [string, string];
  hasBraces?: boolean;
  hasBrackets?: boolean;
  hasParens?: boolean;
  foldingMarkers?: DynamicFoldingMarkers;
  offSide?: boolean;
}

/**
 * Maps variant / derived VS Code language IDs (e.g. `dockercompose`, `snippets`, `cuda-cpp`, `mdx`)
 * to their canonical JetFold analyzer language ID so specialized folding works automatically.
 */
const LANGUAGE_FAMILY_MAP: Readonly<Record<string, string>> = {
  // YAML family
  yml: "yaml",
  dockercompose: "yaml",
  "github-actions-workflow": "yaml",
  helm: "yaml",
  ansible: "yaml",

  // JSON / JSONC family
  snippets: "jsonc",
  json5: "jsonc",
  jsonl: "jsonc",
  postcss: "scss",

  // Batch / CMD family
  cmd: "bat",
  dosbatch: "bat",

  // PowerShell family
  pwsh: "powershell",

  // Shell / Hash-comment script family
  sh: "shellscript",
  bash: "shellscript",
  zsh: "shellscript",
  fish: "shellscript",
  ksh: "shellscript",
  dotenv: "ini",
  ignore: "ini",
  gitignore: "ini",
  gitattributes: "ini",
  editorconfig: "ini",
  "pip-requirements": "ini",
  hosts: "ini",
  ssh_config: "ini",
  conf: "ini",

  // Markdown family
  mdx: "markdown",
  rmd: "markdown",
  quarto: "markdown",

  // Markup / HTML / XML / Component family
  xhtml: "html",
  handlebars: "html",
  razor: "html",
  ejs: "html",
  erb: "html",
  twig: "html",
  liquid: "html",
  astro: "vue",
  xsl: "xml",
  plist: "xml",
  fxml: "xml",
  csproj: "xml",
  fsproj: "xml",
  vbproj: "xml",
  props: "xml",
  targets: "xml",

  // C / C++ / Brace-delimited family
  "cuda-cpp": "cpp",
  "objective-c": "c",
  "objective-cpp": "cpp",
  hlsl: "cpp",
  glsl: "cpp",
  wgsl: "rust",
  groovy: "kotlin",
  scala: "kotlin",
  solidity: "javascript",
  proto: "c",
  proto3: "c",
  zig: "rust",
  hcl: "go",
  terraform: "go",
  "terraform-vars": "go",
  prisma: "go",
  graphql: "go",
  awk: "c",

  // SQL dialects
  pgsql: "postgres",
  plpgsql: "postgres",
  mssql: "sql",
  tsql: "sql",
  sqlite: "sql",
};

/**
 * Normalize a raw VS Code `languageId` into its canonical JetFold analyzer ID.
 */
export function resolveCanonicalLanguageId(languageId: string): string {
  const clean = (languageId || "plaintext").trim().toLowerCase();
  return LANGUAGE_FAMILY_MAP[clean] ?? clean;
}

/**
 * Human-readable description of the folding strategy applied to a language.
 */
export function describeFoldingStrategy(
  rawLanguageId: string,
  dynamicSyntax?: DynamicLanguageSyntax,
): string {
  const canonical = resolveCanonicalLanguageId(rawLanguageId);

  switch (canonical) {
    case "java":
      return "Java 专项策略（注解 / 单行方法 / Getter / 内部类 / JPA / 花括号）";
    case "javascript":
    case "typescript":
    case "javascriptreact":
    case "typescriptreact":
      return "JS / TS 策略（JSDoc / Imports / 花括号 / #region）";
    case "vue":
    case "svelte":
      return "组件混合策略（HTML 模板 / Script 花括号 / Style）";
    case "powershell":
      return "PowerShell 专项策略（函数 / param / @{} / <# 帮助注释 #>）";
    case "bat":
      return "Batch / CMD 专项策略（:label 子程序 / if-for 括号块 / :: & REM 注释）";
    case "json":
    case "jsonc":
      return "JSON / JSONC 专项策略（对象数组层级 + 键值数量智能摘要）";
    case "yaml":
      return "YAML / K8s 专项策略（缩进层级 + EnvVar / ExecAction 摘要）";
    case "markdown":
      return "Markdown 专项策略（Front Matter / 目录 TOC / 表格 / 代码块）";
    case "python":
      return "Python 策略（缩进块 / Docstring / Imports）";
    case "shellscript":
      return "Shell 脚本策略（函数花括号 / # 注释块 / source 导入）";
    case "go":
    case "rust":
    case "c":
    case "cpp":
    case "csharp":
    case "kotlin":
    case "swift":
    case "php":
    case "dart":
      return "花括号结构策略（方法类代码块 / 导入块 / 文档与多行注释）";
    case "html":
    case "xml":
    case "svg":
      return "标记语言策略（标签层级 / <!-- 注释块 --> / #region）";
    case "sql":
    case "mysql":
    case "postgres":
    case "plsql":
      return "SQL 策略（-- 与 /* */ 注释块 / 缩进代码块）";
    case "plaintext":
      return "通用兜底策略（缩进层级 + #region / <editor-fold>）";
    default: {
      if (dynamicSyntax) {
        const traits: string[] = [];
        if (dynamicSyntax.hasBraces) {
          traits.push("{...} 代码块");
        }
        if (dynamicSyntax.lineComment || dynamicSyntax.blockComment) {
          traits.push("注释块");
        }
        if (dynamicSyntax.foldingMarkers?.start) {
          traits.push("折叠标记");
        }
        if (traits.length > 0) {
          return `扩展语法自动适配（${traits.join(" + ")} + 缩进）`;
        }
      }
      return "通用语法与缩进策略";
    }
  }
}

interface RawLanguageConfiguration {
  comments?: {
    lineComment?: string | { comment?: string };
    blockComment?: [string, string];
  };
  brackets?: Array<[string, string]>;
  folding?: {
    offSide?: boolean;
    markers?: {
      start?: string;
      end?: string;
    };
  };
}

// Fault-tolerant JSONC parser for VS Code `language-configuration.json` files.
export function parseLanguageConfigurationJsonc(
  rawJsonc: string,
  languageId: string,
  displayName?: string,
): DynamicLanguageSyntax | undefined {
  const stripped = stripJsoncCommentsAndTrailingCommas(rawJsonc);
  if (!stripped.trim()) {
    return undefined;
  }

  let parsed: RawLanguageConfiguration;
  try {
    parsed = JSON.parse(stripped) as RawLanguageConfiguration;
  } catch {
    return undefined;
  }

  if (!parsed || typeof parsed !== "object") {
    return undefined;
  }

  let lineComment: string | undefined;
  const rawLine = parsed.comments?.lineComment;
  if (typeof rawLine === "string" && rawLine.trim()) {
    lineComment = rawLine.trim();
  } else if (rawLine && typeof rawLine === "object" && typeof rawLine.comment === "string") {
    lineComment = rawLine.comment.trim() || undefined;
  }

  let blockComment: [string, string] | undefined;
  const rawBlock = parsed.comments?.blockComment;
  if (
    Array.isArray(rawBlock) &&
    rawBlock.length >= 2 &&
    typeof rawBlock[0] === "string" &&
    typeof rawBlock[1] === "string" &&
    rawBlock[0].trim() &&
    rawBlock[1].trim()
  ) {
    blockComment = [rawBlock[0].trim(), rawBlock[1].trim()];
  }

  let hasBraces = false;
  let hasBrackets = false;
  let hasParens = false;
  if (Array.isArray(parsed.brackets)) {
    for (const pair of parsed.brackets) {
      if (Array.isArray(pair) && pair.length >= 2) {
        if (pair[0] === "{" && pair[1] === "}") {
          hasBraces = true;
        } else if (pair[0] === "[" && pair[1] === "]") {
          hasBrackets = true;
        } else if (pair[0] === "(" && pair[1] === ")") {
          hasParens = true;
        }
      }
    }
  }

  let foldingMarkers: DynamicFoldingMarkers | undefined;
  const rawMarkers = parsed.folding?.markers;
  if (rawMarkers && (typeof rawMarkers.start === "string" || typeof rawMarkers.end === "string")) {
    foldingMarkers = {
      start: typeof rawMarkers.start === "string" ? rawMarkers.start : undefined,
      end: typeof rawMarkers.end === "string" ? rawMarkers.end : undefined,
    };
  }

  return {
    id: languageId,
    displayName,
    lineComment,
    blockComment,
    hasBraces,
    hasBrackets,
    hasParens,
    foldingMarkers,
    offSide: typeof parsed.folding?.offSide === "boolean" ? parsed.folding.offSide : undefined,
  };
}

// Character-by-character JSONC cleaner that preserves JSON string literals while removing comments and trailing commas.
export function stripJsoncCommentsAndTrailingCommas(input: string): string {
  // Strip UTF-8 BOM if present
  const src = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  let out = "";
  let i = 0;
  const len = src.length;

  while (i < len) {
    const ch = src[i];
    const next = src[i + 1];

    // Preserve JSON string literals verbatim
    if (ch === '"') {
      out += ch;
      i += 1;
      while (i < len) {
        const c = src[i];
        out += c;
        i += 1;
        if (c === "\\") {
          if (i < len) {
            out += src[i];
            i += 1;
          }
          continue;
        }
        if (c === '"') {
          break;
        }
      }
      continue;
    }

    // Single-line comment //
    if (ch === "/" && next === "/") {
      i += 2;
      while (i < len && src[i] !== "\n") {
        i += 1;
      }
      continue;
    }

    // Block comment /* ... */
    if (ch === "/" && next === "*") {
      i += 2;
      while (i < len) {
        if (src[i] === "*" && src[i + 1] === "/") {
          i += 2;
          break;
        }
        i += 1;
      }
      continue;
    }

    out += ch;
    i += 1;
  }

  // Strip trailing commas outside strings: walk once more tracking string state
  let cleaned = "";
  let j = 0;
  const outLen = out.length;
  while (j < outLen) {
    const ch = out[j];
    if (ch === '"') {
      cleaned += ch;
      j += 1;
      while (j < outLen) {
        const c = out[j];
        cleaned += c;
        j += 1;
        if (c === "\\") {
          if (j < outLen) {
            cleaned += out[j];
            j += 1;
          }
          continue;
        }
        if (c === '"') {
          break;
        }
      }
      continue;
    }

    if (ch === ",") {
      let k = j + 1;
      while (k < outLen && (out[k] === " " || out[k] === "\t" || out[k] === "\r" || out[k] === "\n")) {
        k += 1;
      }
      if (k < outLen && (out[k] === "}" || out[k] === "]")) {
        j += 1;
        continue;
      }
    }

    cleaned += ch;
    j += 1;
  }

  return cleaned;
}
