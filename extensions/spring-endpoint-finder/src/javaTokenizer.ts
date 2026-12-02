export type TokenKind =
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
  | "ellipsis"
  | "other";

export interface Token {
  kind: TokenKind;
  text: string;
  line: number;
  character: number;
  endLine: number;
  endCharacter: number;
}

const KEYWORDS = new Set([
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
  "goto",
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
  "return",
  "short",
  "static",
  "strictfp",
  "super",
  "switch",
  "synchronized",
  "this",
  "throw",
  "throws",
  "transient",
  "try",
  "void",
  "volatile",
  "while",
  "record",
  "sealed",
  "permits",
  "var",
  "yield",
]);

function isIdentStart(ch: string): boolean {
  return /[\p{ID_Start}_$]/u.test(ch);
}

function isIdentPart(ch: string): boolean {
  return /[\p{ID_Continue}_$]/u.test(ch);
}

export function tokenizeJava(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 0;
  let character = 0;
  const end = source.length;

  const mark = (): { line: number; character: number; index: number } => ({
    line,
    character,
    index: i,
  });

  const advance = (): string => {
    const ch = source[i];
    i += 1;
    if (ch === "\n") {
      line += 1;
      character = 0;
    } else {
      character += 1;
    }
    return ch;
  };

  const peek = (offset = 0): string => source[i + offset] ?? "";

  const push = (
    kind: TokenKind,
    text: string,
    start: { line: number; character: number },
  ): void => {
    tokens.push({
      kind,
      text,
      line: start.line,
      character: start.character,
      endLine: line,
      endCharacter: character,
    });
  };

  const skipLineComment = (): void => {
    while (i < end && peek() !== "\n") {
      advance();
    }
  };

  const skipBlockComment = (): void => {
    advance(); // *
    while (i < end) {
      const ch = advance();
      if (ch === "*" && peek() === "/") {
        advance();
        return;
      }
    }
  };

  const readString = (quote: string, start: { line: number; character: number }): void => {
    let text = quote;
    while (i < end) {
      const ch = advance();
      text += ch;
      if (ch === "\\") {
        if (i < end) {
          text += advance();
        }
        continue;
      }
      if (ch === quote) {
        break;
      }
    }
    push("string", text, start);
  };

  const readTextBlock = (start: { line: number; character: number }): void => {
    // Opening """ already consumed except we will include them in text.
    let text = '"""';
    while (i < end) {
      const ch = peek();
      if (ch === '"' && peek(1) === '"' && peek(2) === '"') {
        text += '"""';
        advance();
        advance();
        advance();
        break;
      }
      if (ch === "\\") {
        text += advance();
        if (i < end) {
          text += advance();
        }
        continue;
      }
      text += advance();
    }
    push("string", text, start);
  };

  const readChar = (start: { line: number; character: number }): void => {
    let text = "'";
    while (i < end) {
      const ch = advance();
      text += ch;
      if (ch === "\\") {
        if (i < end) {
          text += advance();
        }
        continue;
      }
      if (ch === "'") {
        break;
      }
      if (ch === "\n") {
        break;
      }
    }
    push("char", text, start);
  };

  while (i < end) {
    const ch = peek();

    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n" || ch === "\f") {
      advance();
      continue;
    }

    if (ch === "/" && peek(1) === "/") {
      advance();
      advance();
      skipLineComment();
      continue;
    }
    if (ch === "/" && peek(1) === "*") {
      advance();
      skipBlockComment();
      continue;
    }

    const start = mark();

    if (ch === '"' && peek(1) === '"' && peek(2) === '"') {
      advance();
      advance();
      advance();
      readTextBlock(start);
      continue;
    }
    if (ch === '"') {
      advance();
      readString('"', start);
      continue;
    }
    if (ch === "'") {
      advance();
      readChar(start);
      continue;
    }

    if (ch === "@") {
      advance();
      push("at", "@", start);
      continue;
    }
    if (ch === "(") {
      advance();
      push("lparen", "(", start);
      continue;
    }
    if (ch === ")") {
      advance();
      push("rparen", ")", start);
      continue;
    }
    if (ch === "{") {
      advance();
      push("lbrace", "{", start);
      continue;
    }
    if (ch === "}") {
      advance();
      push("rbrace", "}", start);
      continue;
    }
    if (ch === "[") {
      advance();
      push("lbracket", "[", start);
      continue;
    }
    if (ch === "]") {
      advance();
      push("rbracket", "]", start);
      continue;
    }
    if (ch === "<") {
      advance();
      push("lt", "<", start);
      continue;
    }
    if (ch === ">") {
      advance();
      push("gt", ">", start);
      continue;
    }
    if (ch === ",") {
      advance();
      push("comma", ",", start);
      continue;
    }
    if (ch === ".") {
      if (peek(1) === "." && peek(2) === ".") {
        advance();
        advance();
        advance();
        push("ellipsis", "...", start);
        continue;
      }
      advance();
      push("dot", ".", start);
      continue;
    }
    if (ch === "=") {
      advance();
      push("eq", "=", start);
      continue;
    }
    if (ch === ";") {
      advance();
      push("semi", ";", start);
      continue;
    }
    if (ch === ":") {
      advance();
      push("colon", ":", start);
      continue;
    }

    if (isIdentStart(ch)) {
      let text = "";
      while (i < end && isIdentPart(peek())) {
        text += advance();
      }
      if (text === "non" && peek() === "-" && peek(1) === "s") {
        const maybe = source.slice(i, i + 7);
        if (maybe === "-sealed") {
          for (let n = 0; n < 7; n += 1) {
            text += advance();
          }
        }
      }
      push(KEYWORDS.has(text) ? "keyword" : "ident", text, start);
      continue;
    }

    if (ch >= "0" && ch <= "9") {
      let text = "";
      while (i < end && /[0-9a-fA-FxXlL._]/.test(peek())) {
        text += advance();
      }
      push("number", text, start);
      continue;
    }

    advance();
    push("other", ch, start);
  }

  return tokens;
}

export function unquoteJavaString(text: string): string {
  if (text.startsWith('"""') && text.endsWith('"""') && text.length >= 6) {
    let inner = text.slice(3, -3);
    if (inner.startsWith("\n")) {
      inner = inner.slice(1);
    } else if (inner.startsWith("\r\n")) {
      inner = inner.slice(2);
    }
    return unescapeJava(inner);
  }
  if (
    (text.startsWith('"') && text.endsWith('"') && text.length >= 2) ||
    (text.startsWith("'") && text.endsWith("'") && text.length >= 2)
  ) {
    return unescapeJava(text.slice(1, -1));
  }
  return text;
}

function unescapeJava(value: string): string {
  let result = "";
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (ch !== "\\" || i + 1 >= value.length) {
      result += ch;
      continue;
    }
    i += 1;
    const next = value[i];
    switch (next) {
      case "n":
        result += "\n";
        break;
      case "t":
        result += "\t";
        break;
      case "r":
        result += "\r";
        break;
      case "\\":
      case '"':
      case "'":
        result += next;
        break;
      case "u": {
        const hex = value.slice(i + 1, i + 5);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          result += String.fromCharCode(parseInt(hex, 16));
          i += 4;
        } else {
          result += `u${hex}`;
        }
        break;
      }
      default:
        result += next;
    }
  }
  return result;
}
