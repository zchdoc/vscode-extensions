import { DetectedRange, truncateText } from "../core/types";
import { JavaToken, tokenizeJavaSource } from "./javaTokenizer";

const TYPE_KEYWORDS = new Set(["class", "interface", "enum", "record"]);
const CONTROL_KEYWORDS = new Set([
  "if",
  "for",
  "while",
  "switch",
  "catch",
  "synchronized",
  "try",
  "else",
  "do",
  "finally",
]);

interface BlockScope {
  kind: "type" | "method" | "anonymous" | "other";
  startLine: number;
  lbraceIndex: number;
}

/**
 * Lightweight structural analyzer for Java files:
 * - Stacked & multi-line annotations (including JPA @Query)
 * - Inner classes / interfaces / enums / records
 * - Multi-line anonymous classes (`new Foo(...) { ... }`)
 * - Methods: Simple property accessors (getters/setters), One-line methods, regular method bodies
 */
export function analyzeJava(source: string, lines: readonly string[]): DetectedRange[] {
  const tokens = tokenizeJavaSource(source);
  const ranges: DetectedRange[] = [];

  detectAnnotations(tokens, ranges);
  detectBlocks(tokens, lines, ranges);

  return ranges;
}

function detectAnnotations(tokens: readonly JavaToken[], out: DetectedRange[]): void {
  let i = 0;
  while (i < tokens.length) {
    if (tokens[i].kind !== "at") {
      i += 1;
      continue;
    }

    // Skip `@interface` declaration
    if (tokens[i + 1]?.kind === "keyword" && tokens[i + 1]?.text === "interface") {
      i += 2;
      continue;
    }

    const groupStartLine = tokens[i].line;
    let groupEndLine = tokens[i].endLine;
    let annotationCount = 0;

    while (i < tokens.length && tokens[i].kind === "at") {
      if (tokens[i + 1]?.kind === "keyword" && tokens[i + 1]?.text === "interface") {
        break;
      }

      const annoStartLine = tokens[i].line;
      let j = i + 1;

      // Read qualified annotation name (e.g. org.springframework.data.jpa.repository.Query)
      let annoName = "";
      while (j < tokens.length && (tokens[j].kind === "ident" || tokens[j].kind === "dot")) {
        if (tokens[j].kind === "ident") {
          annoName = tokens[j].text;
        }
        j += 1;
      }

      let annoEndLine = tokens[j - 1]?.endLine ?? annoStartLine;

      // Optional (...) argument list
      if (tokens[j]?.kind === "lparen") {
        const closeParen = findMatching(tokens, j, "lparen", "rparen");
        if (closeParen !== -1) {
          annoEndLine = tokens[closeParen].endLine;
          j = closeParen + 1;
        }
      }

      // Detect multi-line JPA @Query / @NamedQuery specifically
      if ((annoName === "Query" || annoName === "NamedQuery") && annoEndLine > annoStartLine) {
        out.push({
          startLine: annoStartLine,
          endLine: annoEndLine,
          category: "jpaQuery",
          provideRange: true,
          label: `@${annoName}`,
          summary: `@${annoName}(...)`,
        });
      }

      groupEndLine = Math.max(groupEndLine, annoEndLine);
      annotationCount += 1;
      i = j;

      // Continue grouping if the next token is another annotation on the same or next line
      if (tokens[i]?.kind !== "at" || tokens[i].line > groupEndLine + 1) {
        break;
      }
    }

    if (groupEndLine > groupStartLine) {
      out.push({
        startLine: groupStartLine,
        endLine: groupEndLine,
        category: "javaAnnotation",
        provideRange: true,
        summary: annotationCount > 1 ? `${annotationCount} annotations` : undefined,
      });
    }
  }
}

function detectBlocks(
  tokens: readonly JavaToken[],
  lines: readonly string[],
  out: DetectedRange[],
): void {
  const stack: BlockScope[] = [];
  let typeDepth = 0;

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];

    if (tok.kind === "lbrace") {
      const scopeKind = classifyBraceScope(tokens, i, stack);
      const startLine = tok.line;
      if (scopeKind === "type") {
        typeDepth += 1;
      }
      stack.push({ kind: scopeKind, startLine, lbraceIndex: i });
      continue;
    }

    if (tok.kind === "rbrace") {
      const scope = stack.pop();
      if (!scope) {
        continue;
      }

      const endLine = tok.line;
      if (scope.kind === "type") {
        // Inner class if nested inside an outer type (typeDepth >= 2 before decrement)
        if (typeDepth >= 2 && endLine > scope.startLine) {
          out.push({
            startLine: scope.startLine,
            endLine,
            category: "javaInnerClass",
          });
        }
        typeDepth = Math.max(0, typeDepth - 1);
      } else if (scope.kind === "anonymous" && endLine > scope.startLine) {
        out.push({
          startLine: scope.startLine,
          endLine,
          category: "javaAnonymousClass",
        });
      } else if (scope.kind === "method" && endLine > scope.startLine) {
        classifyAndPushMethod(tokens, scope.lbraceIndex, i, scope.startLine, endLine, lines, out);
      }
    }
  }
}

function classifyBraceScope(
  tokens: readonly JavaToken[],
  lbraceIndex: number,
  stack: readonly BlockScope[],
): BlockScope["kind"] {
  const parent = stack[stack.length - 1];

  // Scan backwards up to 200 tokens (stopping at top-level `;`, `{`, `}`) to see what precedes `{`.
  let sawRparen = false;
  let sawNew = false;
  let sawTypeKeyword = false;
  let sawControlKeyword = false;
  let sawEq = false;
  let parenDepth = 0;

  for (let k = lbraceIndex - 1; k >= 0 && lbraceIndex - k <= 200; k -= 1) {
    const t = tokens[k];
    if (t.kind === "rparen") {
      if (parenDepth === 0) {
        sawRparen = true;
      }
      parenDepth += 1;
      continue;
    }
    if (t.kind === "lparen") {
      parenDepth = Math.max(0, parenDepth - 1);
      continue;
    }
    if (parenDepth > 0) {
      continue;
    }
    if (t.kind === "semi" || t.kind === "lbrace" || t.kind === "rbrace") {
      break;
    }

    if (t.kind === "eq") {
      sawEq = true;
    }
    if (t.kind === "keyword") {
      if (TYPE_KEYWORDS.has(t.text)) {
        sawTypeKeyword = true;
        break;
      }
      if (t.text === "new") {
        sawNew = true;
        break;
      }
      if (CONTROL_KEYWORDS.has(t.text)) {
        sawControlKeyword = true;
        break;
      }
    }
  }

  if (sawTypeKeyword) {
    return "type";
  }
  if (sawNew && sawRparen) {
    return "anonymous";
  }
  if (!sawControlKeyword && !sawEq && sawRparen && parent?.kind === "type") {
    return "method";
  }
  return "other";
}

function classifyAndPushMethod(
  tokens: readonly JavaToken[],
  lbraceIndex: number,
  rbraceIndex: number,
  startLine: number,
  endLine: number,
  lines: readonly string[],
  out: DetectedRange[],
): void {
  const innerTokens = tokens.slice(lbraceIndex + 1, rbraceIndex);
  const nonEmptyBodyLines: string[] = [];

  for (let line = startLine + 1; line < endLine; line += 1) {
    const trimmed = lines[line].trim();
    if (trimmed && !trimmed.startsWith("//") && !trimmed.startsWith("/*") && !trimmed.startsWith("*")) {
      nonEmptyBodyLines.push(trimmed);
    }
  }

  // Always record methodBody for general "Method bodies" folding.
  const semiCount = innerTokens.filter((t) => t.kind === "semi").length;
  const hasNestedBlock = innerTokens.some((t) => t.kind === "lbrace");

  if (!hasNestedBlock && semiCount === 1 && nonEmptyBodyLines.length === 1) {
    const singleStmt = nonEmptyBodyLines[0];
    const summary = `{ ${truncateText(singleStmt, 60)} }`;

    if (isSimpleAccessorStatement(singleStmt)) {
      out.push({
        startLine,
        endLine,
        category: "javaSimpleAccessor",
        summary,
      });
    } else {
      out.push({
        startLine,
        endLine,
        category: "javaOneLineMethod",
        summary,
      });
    }
  }

  out.push({
    startLine,
    endLine,
    category: "methodBody",
  });
}

function isSimpleAccessorStatement(statement: string): boolean {
  // Getter: `return foo;` or `return this.foo;`
  if (/^return\s+(?:this\.)?[A-Za-z_$][A-Za-z0-9_$]*\s*;$/.test(statement)) {
    return true;
  }
  // Setter: `this.foo = foo;` or `foo = value;`
  if (/^(?:this\.)?[A-Za-z_$][A-Za-z0-9_$]*\s*=\s*[A-Za-z_$][A-Za-z0-9_$]*\s*;$/.test(statement)) {
    return true;
  }
  return false;
}

function findMatching(
  tokens: readonly JavaToken[],
  openIndex: number,
  openKind: JavaToken["kind"],
  closeKind: JavaToken["kind"],
): number {
  let depth = 0;
  for (let i = openIndex; i < tokens.length; i += 1) {
    if (tokens[i].kind === openKind) {
      depth += 1;
    } else if (tokens[i].kind === closeKind) {
      depth -= 1;
      if (depth === 0) {
        return i;
      }
    }
  }
  return -1;
}
