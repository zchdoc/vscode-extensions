import {
  getMappingAttributes,
  isControllerAnnotationName,
  isMappingAnnotationName,
  parseAnnotation,
  type MappingAttributes,
  type ParsedAnnotation,
} from "./annotationParser";
import { tokenizeJava, type Token } from "./javaTokenizer";
import { combineClassAndMethodPaths } from "./pathUtils";
import type { HttpMethod, ParsedEndpoint } from "./types";

const TYPE_KEYWORDS = new Set(["class", "interface", "enum", "record"]);
const MODIFIER_KEYWORDS = new Set([
  "public",
  "protected",
  "private",
  "static",
  "final",
  "abstract",
  "synchronized",
  "native",
  "default",
  "transient",
  "volatile",
  "strictfp",
  "sealed",
  "non-sealed",
]);

interface TypeInfo {
  name: string;
  annotations: ParsedAnnotation[];
  kind: string;
}

interface MethodInfo {
  name: string;
  annotations: ParsedAnnotation[];
  start: Token;
  end: Token;
}

export function parseSpringEndpoints(source: string): ParsedEndpoint[] {
  const tokens = tokenizeJava(source);
  const packageName = readPackageName(tokens);
  const types: { type: TypeInfo; methods: MethodInfo[] }[] = [];
  walkCompilationUnit(tokens, 0, types);

  const endpoints: ParsedEndpoint[] = [];
  for (const entry of types) {
    const { type, methods } = entry;
    const isController = type.annotations.some((ann) => isControllerAnnotationName(ann.name));
    const classMapping = mergeMappingAttributes(
      type.annotations.filter((ann) => isMappingAnnotationName(ann.name)),
    );
    const mappingMethods = methods.filter((method) =>
      method.annotations.some((ann) => isMappingAnnotationName(ann.name)),
    );
    if (!isController && mappingMethods.length === 0) {
      continue;
    }
    for (const method of mappingMethods) {
      const methodMappings = method.annotations.filter((ann) => isMappingAnnotationName(ann.name));
      for (const annotation of methodMappings) {
        const methodAttrs = getMappingAttributes(annotation);
        const paths = combineClassAndMethodPaths(classMapping.paths, methodAttrs.paths);
        const httpMethods = resolveHttpMethods(methodAttrs.methods, classMapping.methods);
        for (const path of paths) {
          endpoints.push({
            httpMethods,
            path,
            packageName,
            className: type.name,
            methodName: method.name,
            methodStart: { line: method.start.line, character: method.start.character },
            methodEnd: { line: method.end.endLine, character: method.end.endCharacter },
          });
        }
      }
    }
  }
  return endpoints;
}

function resolveHttpMethods(methodLevel: HttpMethod[], classLevel: HttpMethod[]): HttpMethod[] {
  if (methodLevel.length > 0) {
    return methodLevel;
  }
  if (classLevel.length > 0) {
    return classLevel;
  }
  return ["*"];
}

function mergeMappingAttributes(annotations: ParsedAnnotation[]): MappingAttributes {
  if (annotations.length === 0) {
    return { paths: [""], methods: [] };
  }
  const paths: string[] = [];
  const methods: HttpMethod[] = [];
  const pathSet = new Set<string>();
  const methodSet = new Set<HttpMethod>();
  let hasExplicitPath = false;
  for (const annotation of annotations) {
    const attrs = getMappingAttributes(annotation);
    const annotationHasPath = attrs.paths.some((path) => path.length > 0);
    if (annotationHasPath) {
      hasExplicitPath = true;
      for (const path of attrs.paths) {
        if (!pathSet.has(path)) {
          pathSet.add(path);
          paths.push(path);
        }
      }
    }
    for (const method of attrs.methods) {
      if (!methodSet.has(method)) {
        methodSet.add(method);
        methods.push(method);
      }
    }
  }
  if (!hasExplicitPath) {
    return { paths: [""], methods };
  }
  return { paths, methods };
}

function readPackageName(tokens: Token[]): string {
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i].kind === "keyword" && tokens[i].text === "package") {
      const parts: string[] = [];
      let j = i + 1;
      while (j < tokens.length && tokens[j].kind !== "semi") {
        if (tokens[j].kind === "ident") {
          parts.push(tokens[j].text);
        }
        j += 1;
      }
      return parts.join(".");
    }
    if (tokens[i].kind === "keyword" && tokens[i].text === "import") {
      break;
    }
    if (tokens[i].kind === "keyword" && TYPE_KEYWORDS.has(tokens[i].text)) {
      break;
    }
  }
  return "";
}

function walkCompilationUnit(
  tokens: Token[],
  startIndex: number,
  out: { type: TypeInfo; methods: MethodInfo[] }[],
): void {
  let i = startIndex;
  while (i < tokens.length) {
    const parsed = tryParseTypeOrSkip(tokens, i, out);
    i = parsed.nextIndex;
  }
}

function tryParseTypeOrSkip(
  tokens: Token[],
  startIndex: number,
  out: { type: TypeInfo; methods: MethodInfo[] }[],
): { nextIndex: number } {
  const { annotations, modifiersEnd } = collectLeadingAnnotationsAndModifiers(tokens, startIndex);
  const keywordIndex = modifiersEnd;
  const keyword = tokens[keywordIndex];
  if (keyword && keyword.kind === "keyword" && TYPE_KEYWORDS.has(keyword.text)) {
    return parseTypeDeclaration(tokens, keywordIndex, annotations, out);
  }
  if (startIndex >= tokens.length) {
    return { nextIndex: tokens.length };
  }
  // Skip a stray token so we always make progress.
  if (modifiersEnd > startIndex) {
    return { nextIndex: modifiersEnd };
  }
  return { nextIndex: startIndex + 1 };
}

function collectLeadingAnnotationsAndModifiers(
  tokens: Token[],
  startIndex: number,
): { annotations: ParsedAnnotation[]; modifiersEnd: number } {
  const annotations: ParsedAnnotation[] = [];
  let i = startIndex;
  while (i < tokens.length) {
    const token = tokens[i];
    if (token.kind === "at") {
      if (tokens[i + 1]?.kind === "keyword" && tokens[i + 1].text === "interface") {
        break;
      }
      const parsed = parseAnnotation(tokens, i);
      if (!parsed) {
        break;
      }
      annotations.push(parsed.annotation);
      i = parsed.nextIndex;
      continue;
    }
    if (token.kind === "keyword" && MODIFIER_KEYWORDS.has(token.text)) {
      i += 1;
      continue;
    }
    if (token.text === "non-sealed") {
      i += 1;
      continue;
    }
    break;
  }
  return { annotations, modifiersEnd: i };
}

function parseTypeDeclaration(
  tokens: Token[],
  keywordIndex: number,
  annotations: ParsedAnnotation[],
  out: { type: TypeInfo; methods: MethodInfo[] }[],
): { nextIndex: number } {
  const kind = tokens[keywordIndex].text;
  let i = keywordIndex + 1;
  i = skipTypeParameters(tokens, i);
  const nameToken = tokens[i];
  if (!nameToken || (nameToken.kind !== "ident" && nameToken.kind !== "keyword")) {
    return { nextIndex: keywordIndex + 1 };
  }
  const type: TypeInfo = { name: nameToken.text, annotations, kind };
  i += 1;
  const bodyStart = findNextBrace(tokens, i);
  if (bodyStart === undefined) {
    return { nextIndex: i };
  }
  const methods: MethodInfo[] = [];
  if (kind === "class" || kind === "interface") {
    const bodyEnd = parseTypeBody(tokens, bodyStart + 1, type, methods, out);
    out.push({ type, methods });
    return { nextIndex: bodyEnd };
  }
  const skipped = skipBlock(tokens, bodyStart);
  return { nextIndex: skipped };
}

function parseTypeBody(
  tokens: Token[],
  startIndex: number,
  type: TypeInfo,
  methods: MethodInfo[],
  out: { type: TypeInfo; methods: MethodInfo[] }[],
): number {
  let i = startIndex;
  while (i < tokens.length && tokens[i].kind !== "rbrace") {
    const { annotations, modifiersEnd } = collectLeadingAnnotationsAndModifiers(tokens, i);
    let j = modifiersEnd;

    if (tokens[j]?.kind === "rbrace") {
      break;
    }
    if (!tokens[j]) {
      return tokens.length;
    }

    if (tokens[j].kind === "keyword" && tokens[j].text === "static" ) {
      // already consumed as modifier; keep going
    }

    if (tokens[j].kind === "lbrace") {
      i = skipBlock(tokens, j);
      continue;
    }

    if (tokens[j].kind === "keyword" && tokens[j].text === "class" && tokens[j].text && TYPE_KEYWORDS.has(tokens[j].text)) {
      const nested = parseTypeDeclaration(tokens, j, annotations, out);
      i = nested.nextIndex;
      continue;
    }
    if (tokens[j].kind === "keyword" && TYPE_KEYWORDS.has(tokens[j].text)) {
      const nested = parseTypeDeclaration(tokens, j, annotations, out);
      i = nested.nextIndex;
      continue;
    }
    if (tokens[j].kind === "at" && tokens[j + 1]?.kind === "keyword" && tokens[j + 1].text === "interface") {
      const nested = parseTypeDeclaration(tokens, j + 1, annotations, out);
      i = nested.nextIndex;
      continue;
    }

    // Constructor: TypeName (...)
    if (
      (tokens[j].kind === "ident" || tokens[j].kind === "keyword") &&
      tokens[j].text === type.name &&
      isLParenAfterOptionalTypeParams(tokens, j + 1)
    ) {
      i = skipConstructorOrMethodRest(tokens, skipBalanced(tokens, indexOfNext(tokens, j, "lparen") ?? j, "lparen", "rparen"));
      continue;
    }

    const method = tryParseMethod(tokens, j, annotations);
    if (method) {
      methods.push(method.method);
      i = method.nextIndex;
      continue;
    }

    i = skipDeclaration(tokens, j);
  }
  if (tokens[i]?.kind === "rbrace") {
    return i + 1;
  }
  return i;
}

function tryParseMethod(
  tokens: Token[],
  startIndex: number,
  annotations: ParsedAnnotation[],
): { method: MethodInfo; nextIndex: number } | undefined {
  let i = startIndex;
  // Optional type parameters on the method: <T> ReturnType name(
  i = skipTypeParameters(tokens, i);
  const afterType = skipTypeReference(tokens, i);
  if (afterType === undefined || afterType === i) {
    return undefined;
  }
  i = afterType;
  const nameToken = tokens[i];
  if (!nameToken || (nameToken.kind !== "ident" && nameToken.kind !== "keyword")) {
    return undefined;
  }
  i += 1;
  if (tokens[i]?.kind !== "lparen") {
    return undefined;
  }
  const afterParams = skipBalanced(tokens, i, "lparen", "rparen");
  const method: MethodInfo = {
    name: nameToken.text,
    annotations,
    start: nameToken,
    end: nameToken,
  };
  return { method, nextIndex: skipConstructorOrMethodRest(tokens, afterParams) };
}

function skipConstructorOrMethodRest(tokens: Token[], startIndex: number): number {
  let i = startIndex;
  if (tokens[i]?.kind === "keyword" && tokens[i].text === "throws") {
    i += 1;
    while (i < tokens.length && tokens[i].kind !== "lbrace" && tokens[i].kind !== "semi") {
      if (tokens[i].kind === "lparen") {
        i = skipBalanced(tokens, i, "lparen", "rparen");
        continue;
      }
      i += 1;
    }
  }
  if (tokens[i]?.kind === "keyword" && tokens[i].text === "default") {
    // interface default value / annotation default, or default method already handled
    while (i < tokens.length && tokens[i].kind !== "lbrace" && tokens[i].kind !== "semi") {
      i += 1;
    }
  }
  if (tokens[i]?.kind === "lbrace") {
    return skipBlock(tokens, i);
  }
  if (tokens[i]?.kind === "semi") {
    return i + 1;
  }
  return i + (i < tokens.length ? 1 : 0);
}

function skipTypeReference(tokens: Token[], startIndex: number): number | undefined {
  let i = startIndex;
  while (tokens[i]?.kind === "at") {
    const parsed = parseAnnotation(tokens, i);
    if (!parsed) {
      return undefined;
    }
    i = parsed.nextIndex;
  }
  const first = tokens[i];
  if (!first) {
    return undefined;
  }
  if (first.kind !== "ident" && first.kind !== "keyword") {
    return undefined;
  }
  i += 1;
  while (tokens[i]?.kind === "dot" && tokens[i + 1] && (tokens[i + 1].kind === "ident" || tokens[i + 1].kind === "keyword")) {
    i += 2;
  }
  i = skipTypeParameters(tokens, i);
  while (tokens[i]?.kind === "lbracket") {
    const closed = skipBalanced(tokens, i, "lbracket", "rbracket");
    if (closed === i) {
      return undefined;
    }
    i = closed;
  }
  if (tokens[i]?.kind === "ellipsis") {
    i += 1;
  }
  return i;
}

function skipTypeParameters(tokens: Token[], startIndex: number): number {
  if (tokens[startIndex]?.kind !== "lt") {
    return startIndex;
  }
  return skipBalanced(tokens, startIndex, "lt", "gt");
}

function isLParenAfterOptionalTypeParams(tokens: Token[], startIndex: number): boolean {
  const i = skipTypeParameters(tokens, startIndex);
  return tokens[i]?.kind === "lparen";
}

function findNextBrace(tokens: Token[], startIndex: number): number | undefined {
  let i = startIndex;
  let paren = 0;
  let angle = 0;
  let bracket = 0;
  while (i < tokens.length) {
    const kind = tokens[i].kind;
    if (kind === "lparen") {
      paren += 1;
    } else if (kind === "rparen" && paren > 0) {
      paren -= 1;
    } else if (kind === "lt") {
      angle += 1;
    } else if (kind === "gt" && angle > 0) {
      angle -= 1;
    } else if (kind === "lbracket") {
      bracket += 1;
    } else if (kind === "rbracket" && bracket > 0) {
      bracket -= 1;
    } else if (kind === "lbrace" && paren === 0 && angle === 0 && bracket === 0) {
      return i;
    } else if (kind === "semi" && paren === 0 && angle === 0 && bracket === 0) {
      return undefined;
    }
    i += 1;
  }
  return undefined;
}

function skipBlock(tokens: Token[], startIndex: number): number {
  return skipBalanced(tokens, startIndex, "lbrace", "rbrace");
}

function skipBalanced(
  tokens: Token[],
  startIndex: number,
  open: Token["kind"],
  close: Token["kind"],
): number {
  if (tokens[startIndex]?.kind !== open) {
    return startIndex;
  }
  let depth = 0;
  for (let i = startIndex; i < tokens.length; i += 1) {
    if (tokens[i].kind === open) {
      depth += 1;
    } else if (tokens[i].kind === close) {
      depth -= 1;
      if (depth === 0) {
        return i + 1;
      }
    }
  }
  return tokens.length;
}

function skipDeclaration(tokens: Token[], startIndex: number): number {
  let i = startIndex;
  let paren = 0;
  let brace = 0;
  let bracket = 0;
  while (i < tokens.length) {
    const kind = tokens[i].kind;
    if (kind === "lparen") {
      paren += 1;
    } else if (kind === "rparen") {
      paren = Math.max(0, paren - 1);
    } else if (kind === "lbrace") {
      if (paren === 0 && bracket === 0) {
        return skipBlock(tokens, i);
      }
      brace += 1;
    } else if (kind === "rbrace") {
      if (brace === 0 && paren === 0) {
        return i;
      }
      brace = Math.max(0, brace - 1);
    } else if (kind === "lbracket") {
      bracket += 1;
    } else if (kind === "rbracket") {
      bracket = Math.max(0, bracket - 1);
    } else if (kind === "semi" && paren === 0 && brace === 0 && bracket === 0) {
      return i + 1;
    }
    i += 1;
  }
  return i;
}

function indexOfNext(tokens: Token[], startIndex: number, kind: Token["kind"]): number | undefined {
  for (let i = startIndex; i < tokens.length; i += 1) {
    if (tokens[i].kind === kind) {
      return i;
    }
  }
  return undefined;
}
