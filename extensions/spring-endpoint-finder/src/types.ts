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

export interface FilterState {
  query: string;
  methods: HttpMethod[];
  modules: string[];
  controllers: string[];
}

export function displayMethod(methods: HttpMethod[]): string {
  if (methods.length === 0 || methods.includes("*")) {
    return "*";
  }
  return methods.join(",");
}

export function hasActiveFilters(filters: FilterState): boolean {
  return (
    filters.query.trim().length > 0 ||
    filters.methods.length > 0 ||
    filters.modules.length > 0 ||
    filters.controllers.length > 0
  );
}

export function endpointMatchesFilter(endpoint: Endpoint, filters: FilterState): boolean {
  if (filters.methods.length > 0) {
    const matchesMethod = endpoint.httpMethods.some((method) => {
      if (method === "*") {
        return true;
      }
      return filters.methods.includes(method);
    });
    if (!matchesMethod) {
      return false;
    }
  }
  if (filters.modules.length > 0 && !filters.modules.includes(endpoint.moduleName)) {
    return false;
  }
  if (filters.controllers.length > 0 && !filters.controllers.includes(endpoint.className)) {
    return false;
  }
  const query = filters.query.trim().toLowerCase();
  if (!query) {
    return true;
  }
  const haystack = [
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
  return haystack.includes(query);
}

export function emptyFilters(): FilterState {
  return { query: "", methods: [], modules: [], controllers: [] };
}
