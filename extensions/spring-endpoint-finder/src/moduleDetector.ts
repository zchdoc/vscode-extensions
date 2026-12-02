import path from "node:path";
import * as vscode from "vscode";
import {
  disambiguateModuleNames,
  normalizeFsPath,
  parseGradleProjectName,
  parseMavenArtifactId,
  SCAN_EXCLUDE,
} from "./moduleUtils";
import type { ModuleInfo } from "./types";

export { SCAN_EXCLUDE };

export async function discoverModules(
  folders: readonly vscode.WorkspaceFolder[],
): Promise<ModuleInfo[]> {
  const modules: ModuleInfo[] = [];
  for (const folder of folders) {
    const found = await vscode.workspace.findFiles(
      new vscode.RelativePattern(folder, "**/{pom.xml,build.gradle,build.gradle.kts}"),
      SCAN_EXCLUDE,
    );
    const byRoot = new Map<string, ModuleInfo>();
    for (const uri of found) {
      const rootPath = normalizeFsPath(path.dirname(uri.fsPath));
      if (byRoot.has(rootPath)) {
        continue;
      }
      let name: string | undefined;
      try {
        const text = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("utf8");
        name =
          path.basename(uri.fsPath) === "pom.xml"
            ? parseMavenArtifactId(text)
            : parseGradleProjectName(text);
      } catch {
        name = undefined;
      }
      byRoot.set(rootPath, {
        name: name || path.basename(rootPath) || folder.name,
        rootPath,
      });
    }
    const folderRoot = normalizeFsPath(folder.uri.fsPath);
    if (!byRoot.has(folderRoot)) {
      byRoot.set(folderRoot, { name: folder.name, rootPath: folderRoot });
    }
    modules.push(...byRoot.values());
  }
  return disambiguateModuleNames(modules);
}

export function fallbackModuleName(fileFsPath: string): string {
  const uri = vscode.Uri.file(fileFsPath);
  return vscode.workspace.getWorkspaceFolder(uri)?.name ?? path.basename(path.dirname(fileFsPath));
}
