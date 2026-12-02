/**
 * Normalize and concatenate Spring MVC class-level and method-level paths.
 * Empty segments are ignored. The result always starts with a single leading
 * slash, except when the only meaningful content is a placeholder like
 * `${Constants.PATH}` with no slash prefix — that still gets a leading slash.
 */
export function normalizePath(path: string): string {
  const trimmed = path.trim();
  if (trimmed.length === 0) {
    return "";
  }
  return trimmed.replace(/\\/g, "/");
}

export function splitPathSegments(path: string): string[] {
  const normalized = normalizePath(path);
  if (normalized.length === 0) {
    return [];
  }
  const segments: string[] = [];
  let current = "";
  let placeholderDepth = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    const next = normalized[i + 1];
    if (ch === "$" && next === "{") {
      placeholderDepth += 1;
      current += ch;
      continue;
    }
    if (ch === "}" && placeholderDepth > 0) {
      placeholderDepth -= 1;
      current += ch;
      continue;
    }
    if (ch === "/" && placeholderDepth === 0) {
      if (current.length > 0) {
        segments.push(current);
        current = "";
      }
      continue;
    }
    current += ch;
  }
  if (current.length > 0) {
    segments.push(current);
  }
  return segments;
}

export function joinPaths(...parts: string[]): string {
  const segments = parts.flatMap((part) => splitPathSegments(part));
  if (segments.length === 0) {
    return "/";
  }
  return `/${segments.join("/")}`;
}

export function combineClassAndMethodPaths(
  classPaths: string[],
  methodPaths: string[],
): string[] {
  const bases = classPaths.length > 0 ? classPaths : [""];
  const leaves = methodPaths.length > 0 ? methodPaths : [""];
  const results: string[] = [];
  const seen = new Set<string>();
  for (const base of bases) {
    for (const leaf of leaves) {
      const combined = joinPaths(base, leaf);
      if (!seen.has(combined)) {
        seen.add(combined);
        results.push(combined);
      }
    }
  }
  return results;
}
