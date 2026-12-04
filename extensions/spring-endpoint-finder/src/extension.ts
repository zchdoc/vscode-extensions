import * as vscode from "vscode";
import { EndpointPanel, VIEW_ID } from "./endpointPanel";
import { EndpointStore } from "./endpointStore";
import { WorkspaceScanner } from "./scanner";
import type { Endpoint } from "./types";

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("Spring Endpoints");
  const store = new EndpointStore();
  const scanner = new WorkspaceScanner(store, output);
  const panel = new EndpointPanel(context.extensionUri, store);
  const scan = (title: string): Promise<void> => panel.trackScan(() => fullScan(scanner, store, title));

  const javaWatcher = vscode.workspace.createFileSystemWatcher("**/*.java");
  const buildWatcher = vscode.workspace.createFileSystemWatcher("**/{pom.xml,build.gradle,build.gradle.kts}");

  let debounce: ReturnType<typeof setTimeout> | undefined;
  const pendingJava = new Map<string, { uri: vscode.Uri; deleted: boolean }>();
  let modulesDirty = false;

  const flush = (): void => {
    debounce = undefined;
    const javaBatch = [...pendingJava.values()];
    pendingJava.clear();
    const needModuleRefresh = modulesDirty;
    modulesDirty = false;
    void (async () => {
      if (needModuleRefresh) {
        await scanner.refreshModules();
      }
      for (const item of javaBatch) {
        if (item.deleted) {
          scanner.removeFile(item.uri.fsPath);
        } else {
          await scanner.scanFile(item.uri);
        }
      }
    })();
  };

  const autoRefreshEnabled = (): boolean =>
    vscode.workspace.getConfiguration("springEndpointFinder").get("autoRefresh", true);

  const scheduleJava = (uri: vscode.Uri, deleted = false): void => {
    if (!autoRefreshEnabled()) {
      return;
    }
    pendingJava.set(uri.fsPath, { uri, deleted });
    if (debounce) {
      clearTimeout(debounce);
    }
    debounce = setTimeout(flush, 300);
  };

  const scheduleModules = (): void => {
    if (!autoRefreshEnabled()) {
      return;
    }
    modulesDirty = true;
    if (debounce) {
      clearTimeout(debounce);
    }
    debounce = setTimeout(flush, 300);
  };

  context.subscriptions.push(
    output,
    vscode.window.registerWebviewViewProvider(VIEW_ID, panel),
    store.onDidChange(() => panel.updateEndpoints()),
    javaWatcher,
    javaWatcher.onDidCreate((uri) => scheduleJava(uri)),
    javaWatcher.onDidChange((uri) => scheduleJava(uri)),
    javaWatcher.onDidDelete((uri) => scheduleJava(uri, true)),
    buildWatcher,
    buildWatcher.onDidCreate(() => scheduleModules()),
    buildWatcher.onDidChange(() => scheduleModules()),
    buildWatcher.onDidDelete(() => scheduleModules()),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      void scan("正在扫描 Spring endpoints…");
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("springEndpointFinder.autoRefresh") && autoRefreshEnabled()) {
        void scan("正在扫描 Spring endpoints…");
      }
    }),
    vscode.commands.registerCommand("springEndpointFinder.show", () => panel.focus()),
    vscode.commands.registerCommand("springEndpointFinder.refresh", () =>
      scan("正在全量扫描 Spring endpoints…"),
    ),
    vscode.commands.registerCommand("springEndpointFinder.search", () => panel.focus("search")),
    vscode.commands.registerCommand("springEndpointFinder.filter", () => panel.focus("filters")),
    vscode.commands.registerCommand("springEndpointFinder.filterMethod", () => panel.focus("methods")),
    vscode.commands.registerCommand("springEndpointFinder.filterModule", () => panel.focus("modules")),
    vscode.commands.registerCommand("springEndpointFinder.filterController", () => panel.focus("controllers")),
    vscode.commands.registerCommand("springEndpointFinder.clearFilters", () => panel.focus("clear")),
    vscode.commands.registerCommand("springEndpointFinder.copyPath", async (item?: unknown) => {
      const endpoint = extractEndpoint(item);
      if (!endpoint) {
        return;
      }
      await vscode.env.clipboard.writeText(endpoint.path);
    }),
  );

  void scan("正在扫描 Spring endpoints…");
}

export function deactivate(): void {}

async function fullScan(scanner: WorkspaceScanner, store: EndpointStore, title: string): Promise<void> {
  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Window, title, cancellable: false },
    async (progress) => {
      let last = 0;
      await scanner.fullScan((done, total) => {
        const pct = total === 0 ? 100 : Math.floor((Math.min(done, total) / total) * 100);
        progress.report({ increment: Math.max(0, pct - last), message: `${Math.min(done, total)}/${total}` });
        last = pct;
      });
      vscode.window.setStatusBarMessage(`Spring Endpoints: 已扫描到 ${store.all().length} 个`, 4000);
    },
  );
}

function extractEndpoint(item: unknown): Endpoint | undefined {
  if (!item || typeof item !== "object") {
    return undefined;
  }
  if ("endpoint" in item && item.endpoint && typeof item.endpoint === "object") {
    return item.endpoint as Endpoint;
  }
  if ("path" in item && "httpMethods" in item) {
    return item as Endpoint;
  }
  return undefined;
}
