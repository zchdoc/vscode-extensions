import { unquoteJavaString, type Token } from "./javaTokenizer";
import type { HttpMethod, SourcePosition } from "./types";
import { HTTP_METHODS } from "./types";

export type ArgValue =
  | { type: "string"; value: string }
  | { type: "ident"; value: string }
  | { type: "array"; values: ArgValue[] }
  | { type: "annotation"; value: ParsedAnnotation }
  | { type: "other"; raw: string };

export interface ParsedAnnotation {
  name: string;
  qualifiedName: string;
  positional: ArgValue[];
  named: Record<string, ArgValue>;
  start: SourcePosition;
}

export interface MappingAttributes {
  paths: string[];
  methods: HttpMethod[];
}

const MAPPING_ANNOTATIONS: Record<string, HttpMethod[] | undefined> = {
  RequestMapping: undefined,
  GetMapping: ["GET"],
  PostMapping: ["POST"],
  PutMapping: ["PUT"],
  PatchMapping: ["PATCH"],
  DeleteMapping: ["DELETE"],
};

const HTTP_METHOD_SET = new Set<string>(HTTP_METHODS);

export function isMappingAnnotationName(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(MAPPING_ANNOTATIONS, simpleName(name));
}

export function isControllerAnnotationName(name: string): boolean {
  const simple = simpleName(name);
  if (simple === "ControllerAdvice" || simple === "RestControllerAdvice") {
    return false;
  }
  return simple === "Controller" || simple === "RestController";
}

export function mappingMethodsForAnnotation(name: string): HttpMethod[] | undefined {
  return MAPPING_ANNOTATIONS[simpleName(name)];
}

export function simpleName(qualified: string): string {
  const parts = qualified.split(".");
  return parts[parts.length - 1] ?? qualified;
}

export function parseAnnotation(
  tokens: Token[],
  startIndex: number,
): { annotation: ParsedAnnotation; nextIndex: number } | undefined {
  let i = startIndex;
  if (tokens[i]?.kind !== "at") {
    return undefined;
  }
  const startToken = tokens[i];
  i += 1;
  if (tokens[i]?.kind === "keyword" && tokens[i].text === "interface") {
    return undefined;
  }
  const nameToken = consumeQualifiedName(tokens, i);
  if (!nameToken) {
    return undefined;
  }
  i = nameToken.nextIndex;
  const annotation: ParsedAnnotation = {
    name: simpleName(nameToken.qualifiedName),
    qualifiedName: nameToken.qualifiedName,
    positional: [],
    named: {},
    start: { line: startToken.line, character: startToken.character },
  };
  if (tokens[i]?.kind === "lparen") {
    i += 1;
    const args = parseArgumentList(tokens, i, "rparen");
    annotation.positional = args.positional;
    annotation.named = args.named;
    i = args.nextIndex;
    if (tokens[i]?.kind === "rparen") {
      i += 1;
    }
  }
  return { annotation, nextIndex: i };
}

function consumeQualifiedName(
  tokens: Token[],
  startIndex: number,
): { qualifiedName: string; nextIndex: number } | undefined {
  let i = startIndex;
  const first = tokens[i];
  if (!first || (first.kind !== "ident" && first.kind !== "keyword")) {
    return undefined;
  }
  let name = first.text;
  i += 1;
  while (tokens[i]?.kind === "dot" && tokens[i + 1] && (tokens[i + 1].kind === "ident" || tokens[i + 1].kind === "keyword")) {
    name += `.${tokens[i + 1].text}`;
    i += 2;
  }
  return { qualifiedName: name, nextIndex: i };
}

function parseArgumentList(
  tokens: Token[],
  startIndex: number,
  closer: "rparen" | "rbrace",
): { positional: ArgValue[]; named: Record<string, ArgValue>; nextIndex: number } {
  const positional: ArgValue[] = [];
  const named: Record<string, ArgValue> = {};
  let i = startIndex;
  while (i < tokens.length && tokens[i].kind !== closer) {
    if (tokens[i].kind === "comma") {
      i += 1;
      continue;
    }
    const isNamed =
      (tokens[i].kind === "ident" || tokens[i].kind === "keyword") && tokens[i + 1]?.kind === "eq";
    if (isNamed) {
      const key = tokens[i].text;
      i += 2;
      const value = parseValue(tokens, i);
      named[key] = value.value;
      i = value.nextIndex;
      continue;
    }
    const value = parseValue(tokens, i);
    positional.push(value.value);
    i = value.nextIndex;
  }
  return { positional, named, nextIndex: i };
}

function parseValue(tokens: Token[], startIndex: number): { value: ArgValue; nextIndex: number } {
  const token = tokens[startIndex];
  if (!token) {
    return { value: { type: "other", raw: "" }, nextIndex: startIndex };
  }
  if (token.kind === "string" || token.kind === "char") {
    return {
      value: { type: "string", value: unquoteJavaString(token.text) },
      nextIndex: startIndex + 1,
    };
  }
  if (token.kind === "lbrace") {
    const inner = parseArgumentList(tokens, startIndex + 1, "rbrace");
    let nextIndex = inner.nextIndex;
    if (tokens[nextIndex]?.kind === "rbrace") {
      nextIndex += 1;
    }
    return {
      value: { type: "array", values: inner.positional },
      nextIndex,
    };
  }
  if (token.kind === "at") {
    const parsed = parseAnnotation(tokens, startIndex);
    if (parsed) {
      return { value: { type: "annotation", value: parsed.annotation }, nextIndex: parsed.nextIndex };
    }
  }
  const qualified = consumeQualifiedName(tokens, startIndex);
  if (qualified) {
    return { value: { type: "ident", value: qualified.qualifiedName }, nextIndex: qualified.nextIndex };
  }
  return { value: { type: "other", raw: token.text }, nextIndex: startIndex + 1 };
}

export function getMappingAttributes(annotation: ParsedAnnotation): MappingAttributes {
  const implicitMethods = mappingMethodsForAnnotation(annotation.name);
  if (implicitMethods === undefined && !isMappingAnnotationName(annotation.name)) {
    return { paths: [""], methods: [] };
  }
  const pathArg = annotation.named.path ?? annotation.named.value ?? annotation.positional[0];
  const paths = argToPaths(pathArg);
  const methodsFromAttr = argToMethods(annotation.named.method);
  const methods = implicitMethods ?? methodsFromAttr;
  return { paths, methods };
}

function argToPaths(arg: ArgValue | undefined): string[] {
  if (!arg) {
    return [""];
  }
  if (arg.type === "string") {
    return [arg.value];
  }
  if (arg.type === "ident") {
    return [`\${${arg.value}}`];
  }
  if (arg.type === "array") {
    if (arg.values.length === 0) {
      return [""];
    }
    return arg.values.flatMap((value) => argToPaths(value));
  }
  return [""];
}

function argToMethods(arg: ArgValue | undefined): HttpMethod[] {
  if (!arg) {
    return [];
  }
  if (arg.type === "array") {
    return uniqueMethods(arg.values.flatMap((value) => argToMethods(value)));
  }
  if (arg.type === "string") {
    return methodFromName(arg.value);
  }
  if (arg.type === "ident") {
    const simple = simpleName(arg.value);
    return methodFromName(simple);
  }
  return [];
}

function methodFromName(name: string): HttpMethod[] {
  const upper = name.replace(/^RequestMethod\./, "").replace(/^HttpMethod\./, "").toUpperCase();
  if (upper === "ALL" || upper === "ANY") {
    return ["*"];
  }
  if (HTTP_METHOD_SET.has(upper)) {
    return [upper as HttpMethod];
  }
  return [];
}

function uniqueMethods(methods: HttpMethod[]): HttpMethod[] {
  const seen = new Set<HttpMethod>();
  const result: HttpMethod[] = [];
  for (const method of methods) {
    if (!seen.has(method)) {
      seen.add(method);
      result.push(method);
    }
  }
  return result;
}
