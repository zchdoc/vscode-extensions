import path from "node:path";
import * as vscode from "vscode";
import type { EndpointStore } from "./endpointStore";
import { parseSpringEndpoints } from "./javaParser";
import { discoverModules, fallbackModuleName, SCAN_EXCLUDE } from "./moduleDetector";
import { isExcludedPath, isSkippableJavaFile, pickModuleForFile } from "./moduleUtils";
import type { Endpoint, ModuleInfo, ParsedEndpoint } from "./types";

const JAVA_BATCH_SIZE = 32;

export class WorkspaceScanner {
  private modules: ModuleInfo[] = [];
  private scanGeneration = 0;

  constructor(
    private readonly store: EndpointStore,
    private readonly output: vscode.OutputChannel,
  ) {}

  get currentModules(): ModuleInfo[] {
    return this.modules;
  }

  async fullScan(onProgress?: (done: number, total: number) => void): Promise<void> {
    const generation = ++this.scanGeneration;
    const folders = vscode.workspace.workspaceFolders;
    if (!folders?.length) {
      this.modules = [];
      this.store.clear();
      return;
    }
    this.output.appendLine(`Full scan started in ${folders.length} workspace folder(s).`);
    this.modules = await discoverModules(folders);
    if (generation !== this.scanGeneration) {
      return;
    }
    const javaFiles = await vscode.workspace.findFiles("**/*.java", SCAN_EXCLUDE);
    if (generation !== this.scanGeneration) {
      return;
    }
    this.store.beginBatch();
    this.store.clear();
    try {
      for (let index = 0; index < javaFiles.length; index += JAVA_BATCH_SIZE) {
        if (generation !== this.scanGeneration) {
          return;
        }
        const slice = javaFiles.slice(index, index + JAVA_BATCH_SIZE);
        await Promise.all(slice.map((uri) => this.scanFile(uri, false)));
        onProgress?.(Math.min(index + JAVA_BATCH_SIZE, javaFiles.length), javaFiles.length);
        await yieldToEventLoop();
      }
    } finally {
      this.store.endBatch();
    }
    if (generation === this.scanGeneration) {
      this.output.appendLine(
        `Full scan finished: ${this.store.all().length} endpoint(s) in ${javaFiles.length} Java file(s).`,
      );
    }
  }

  async scanFile(uri: vscode.Uri, logFailures = true): Promise<void> {
    if (isExcludedPath(uri.fsPath) || isSkippableJavaFile(uri.fsPath)) {
      this.store.removeFile(uri.fsPath);
      return;
    }
    try {
      const raw = await vscode.workspace.fs.readFile(uri);
      const text = Buffer.from(raw).toString("utf8").replace(/^\uFEFF/, "");
      const parsed = parseSpringEndpoints(text);
      const endpoints = parsed.map((item) => this.toEndpoint(item, uri));
      this.store.replaceFile(uri.fsPath, endpoints);
    } catch (error) {
      if (logFailures) {
        this.output.appendLine(`Failed to scan ${uri.fsPath}: ${String(error)}`);
      }
      this.store.replaceFile(uri.fsPath, []);
    }
  }

  removeFile(fsPath: string): void {
    this.store.removeFile(fsPath);
  }

  async refreshModules(): Promise<void> {
    const folders = vscode.workspace.workspaceFolders ?? [];
    this.modules = await discoverModules(folders);
    this.store.reassignModules(this.modules, fallbackModuleName);
  }

  private toEndpoint(parsed: ParsedEndpoint, uri: vscode.Uri): Endpoint {
    const module = pickModuleForFile(uri.fsPath, this.modules);
    const moduleName = module?.name ?? fallbackModuleName(uri.fsPath);
    const moduleRoot = module?.rootPath ?? path.dirname(uri.fsPath);
    return {
      id: `${uri.fsPath}:${parsed.methodStart.line}:${parsed.methodStart.character}:${parsed.httpMethods.join(",")}:${parsed.path}`,
      httpMethods: parsed.httpMethods,
      path: parsed.path,
      packageName: parsed.packageName,
      className: parsed.className,
      methodName: parsed.methodName,
      moduleName,
      moduleRoot,
      fileFsPath: uri.fsPath,
      uriString: uri.toString(),
      startLine: parsed.methodStart.line,
      startCharacter: parsed.methodStart.character,
      endLine: parsed.methodEnd.line,
      endCharacter: parsed.methodEnd.character,
    };
  }
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}
