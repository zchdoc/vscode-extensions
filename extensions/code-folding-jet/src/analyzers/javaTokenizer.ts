export type JavaTokenKind =
  | "ident"
  | "keyword"
  | "string"
  | "char"
  | "number"
  | "at"
  | "lparen"
  | "rparen"
  | "lbrace"
  | "rbrace"
  | "lbracket"
  | "rbracket"
  | "lt"
  | "gt"
  | "comma"
  | "dot"
  | "eq"
  | "semi"
  | "colon"
  | "other";

export interface JavaToken {
  kind: JavaTokenKind;
  text: string;
  line: number;
  endLine: number;
}

const JAVA_KEYWORDS = new Set([
  "abstract",
  "assert",
  "boolean",
  "break",
  "byte",
  "case",
  "catch",
  "char",
  "class",
  "const",
  "continue",
  "default",
  "do",
  "double",
  "else",
  "enum",
  "extends",
  "final",
  "finally",
  "float",
  "for",
  "if",
  "implements",
  "import",
  "instanceof",
  "int",
  "interface",
  "long",
  "native",
  "new",
  "package",
  "private",
  "protected",
  "public",
  "record",
  "return",
  "sealed",
  "short",
  "static",
  "super",
  "switch",
  "synchronized",
  "this",
  "throw",
  "throws",
  "transient",
  "try",
  "var",
  "void",
  "volatile",
  "while",
]);

function isIdentStart(ch: string): boolean {
  return /[A-Za-z_$]/.test(ch);
}

function isIdentPart(ch: string): boolean {
  return /[A-Za-z0-9_$]/.test(ch);
}

/**
 * Lightweight single-pass Java tokenizer (comments stripped, strings and text blocks handled).
 */
export function tokenizeJavaSource(source: string): JavaToken[] {
  const tokens: JavaToken[] = [];
  let i = 0;
  let line = 0;
  const len = source.length;

  const peek = (offset = 0): string => source[i + offset] ?? "";
  const advance = (): string => {
    const ch = source[i];
    i += 1;
    if (ch === "\n") {
      line += 1;
    }
    return ch;
  };

  while (i < len) {
    const ch = peek();

    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n" || ch === "\f") {
      advance();
      continue;
    }

    // Line comment
    if (ch === "/" && peek(1) === "/") {
      while (i < len && peek() !== "\n") {
        advance();
      }
      continue;
    }

    // Block comment
    if (ch === "/" && peek(1) === "*") {
      advance();
      advance();
      while (i < len) {
        const c = advance();
        if (c === "*" && peek() === "/") {
          advance();
          break;
        }
      }
      continue;
    }

    const startLine = line;

    // Text block """..."""
    if (ch === '"' && peek(1) === '"' && peek(2) === '"') {
      let text = '"""';
      advance();
      advance();
      advance();
      while (i < len) {
        if (peek() === '"' && peek(1) === '"' && peek(2) === '"') {
          text += '"""';
          advance();
          advance();
          advance();
          break;
        }
        if (peek() === "\\") {
          text += advance();
          if (i < len) {
            text += advance();
          }
          continue;
        }
        text += advance();
      }
      tokens.push({ kind: "string", text, line: startLine, endLine: line });
      continue;
    }

    // Double-quoted string
    if (ch === '"') {
      let text = advance();
      while (i < len) {
        const c = advance();
        text += c;
        if (c === "\\") {
          if (i < len) {
            text += advance();
          }
          continue;
        }
        if (c === '"' || c === "\n") {
          break;
        }
      }
      tokens.push({ kind: "string", text, line: startLine, endLine: line });
      continue;
    }

    // Char literal
    if (ch === "'") {
      let text = advance();
      while (i < len) {
        const c = advance();
        text += c;
        if (c === "\\") {
          if (i < len) {
            text += advance();
          }
          continue;
        }
        if (c === "'" || c === "\n") {
          break;
        }
      }
      tokens.push({ kind: "char", text, line: startLine, endLine: line });
      continue;
    }

    // Single-character punctuation
    const punct: Record<string, JavaTokenKind> = {
      "@": "at",
      "(": "lparen",
      ")": "rparen",
      "{": "lbrace",
      "}": "rbrace",
      "[": "lbracket",
      "]": "rbracket",
      "<": "lt",
      ">": "gt",
      ",": "comma",
      ".": "dot",
      "=": "eq",
      ";": "semi",
      ":": "colon",
    };
    if (ch in punct) {
      advance();
      tokens.push({ kind: punct[ch], text: ch, line: startLine, endLine: line });
      continue;
    }

    if (isIdentStart(ch)) {
      let text = "";
      while (i < len && isIdentPart(peek())) {
        text += advance();
      }
      tokens.push({
        kind: JAVA_KEYWORDS.has(text) ? "keyword" : "ident",
        text,
        line: startLine,
        endLine: line,
      });
      continue;
    }

    if (ch >= "0" && ch <= "9") {
      let text = "";
      while (i < len && /[0-9a-fA-FxXlLdDfF._]/.test(peek())) {
        text += advance();
      }
      tokens.push({ kind: "number", text, line: startLine, endLine: line });
      continue;
    }

    advance();
    tokens.push({ kind: "other", text: ch, line: startLine, endLine: line });
  }

  return tokens;
}
