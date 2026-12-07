import path from "node:path";
import type { ModuleInfo } from "./types";

export const SCAN_EXCLUDE =
  "**/{node_modules,target,build,out,bin,.git,.gradle,.idea,.svn,cvs}/**";

const EXCLUDED_SEGMENT = /(?:^|\/)(?:node_modules|target|build|out|bin|\.git|\.gradle|\.idea|\.svn|cvs)(?:\/|$)/;

export function normalizeFsPath(fsPath: string): string {
  return path
    .normalize(fsPath.replace(/\\/g, "/"))
    .replace(/\\/g, "/")
    .replace(/\/+$/, "");
}

export function isExcludedPath(fsPath: string): boolean {
  return EXCLUDED_SEGMENT.test(normalizeFsPath(fsPath));
}

export function isSkippableJavaFile(fsPath: string): boolean {
  const base = path.basename(fsPath);
  return base === "package-info.java" || base === "module-info.java";
}

export function parseMavenArtifactId(pomText: string): string | undefined {
  const withoutComments = pomText.replace(/<!--[\s\S]*?-->/g, "");
  const withoutParent = withoutComments.replace(/<parent>[\s\S]*?<\/parent>/i, "");
  const match = withoutParent.match(/<artifactId>\s*([^<]+?)\s*<\/artifactId>/i);
  const value = match?.[1]?.trim();
  return value ? value : undefined;
}

export function parseGradleProjectName(text: string): string | undefined {
  const match =
    text.match(/rootProject\s*\.\s*name\s*=\s*['"]([^'"]+)['"]/) ??
    text.match(/^\s*name\s*=\s*['"]([^'"]+)['"]/m);
  const value = match?.[1]?.trim();
  return value ? value : undefined;
}

export function pickModuleForFile(filePath: string, modules: ModuleInfo[]): ModuleInfo | undefined {
  const file = normalizeFsPath(filePath);
  let best: ModuleInfo | undefined;
  let bestLength = -1;
  for (const module of modules) {
    const root = normalizeFsPath(module.rootPath);
    if (file === root || file.startsWith(`${root}/`)) {
      if (root.length > bestLength) {
        best = { name: module.name, rootPath: root };
        bestLength = root.length;
      }
    }
  }
  return best;
}

export function disambiguateModuleNames(modules: ModuleInfo[]): ModuleInfo[] {
  const byName = new Map<string, ModuleInfo[]>();
  for (const module of modules) {
    const list = byName.get(module.name) ?? [];
    list.push(module);
    byName.set(module.name, list);
  }
  for (const group of byName.values()) {
    if (group.length < 2) {
      continue;
    }
    for (const module of group) {
      const parent = path.basename(path.dirname(module.rootPath.replace(/\\/g, "/")));
      if (parent && parent !== "." && parent !== "/") {
        module.name = `${parent}/${module.name}`;
      }
    }
  }
  return modules;
}
