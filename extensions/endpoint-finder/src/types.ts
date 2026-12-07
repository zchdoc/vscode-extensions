export const HTTP_METHODS = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
  "TRACE",
] as const;

export type StandardHttpMethod = (typeof HTTP_METHODS)[number];
export type HttpMethod = StandardHttpMethod | "*";

export interface SourcePosition {
  line: number;
  character: number;
}

export interface ParsedEndpoint {
  httpMethods: HttpMethod[];
  path: string;
  packageName: string;
  className: string;
  methodName: string;
  methodStart: SourcePosition;
  methodEnd: SourcePosition;
}

export interface ModuleInfo {
  name: string;
  rootPath: string;
}

export interface Endpoint {
  id: string;
  httpMethods: HttpMethod[];
  path: string;
  packageName: string;
  className: string;
  methodName: string;
  moduleName: string;
  moduleRoot: string;
  fileFsPath: string;
  uriString: string;
  startLine: number;
  startCharacter: number;
  endLine: number;
  endCharacter: number;
}

export function displayMethod(methods: HttpMethod[]): string {
  if (methods.length === 0 || methods.includes("*")) {
    return "*";
  }
  return methods.join(",");
}

export function endpointSearchText(endpoint: Endpoint): string {
  return [
    endpoint.path,
    displayMethod(endpoint.httpMethods),
    endpoint.httpMethods.join(" "),
    endpoint.className,
    endpoint.methodName,
    endpoint.moduleName,
    endpoint.packageName,
  ]
    .join("\n")
    .toLowerCase();
}
