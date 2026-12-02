import * as vscode from "vscode";
import { EndpointStore } from "./endpointStore";
import { EndpointTreeProvider } from "./endpointTreeProvider";
import { WorkspaceScanner } from "./scanner";
import { HTTP_METHODS, displayMethod, type Endpoint, type HttpMethod } from "./types";

const VIEW_ID = "springEndpointFinder.endpoints";

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel("Spring Endpoints");
  const store = new EndpointStore();
  const scanner = new WorkspaceScanner(store, output);
  const provider = new EndpointTreeProvider(store);
  const treeView = vscode.window.createTreeView(VIEW_ID, {
    treeDataProvider: provider,
    showCollapseAll: true,
  });

  const updateContexts = (): void => {
    const all = store.all();
    const filtered = store.filtered();
    void vscode.commands.executeCommand("setContext", "springEndpointFinder.hasEndpoints", all.length > 0);
    void vscode.commands.executeCommand("setContext", "springEndpointFinder.hasFilters", store.hasActiveFilters());
    treeView.description = describeView(store, filtered.length, all.length);
  };
  updateContexts();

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
    treeView,
    store.onDidChange(updateContexts),
    javaWatcher,
    javaWatcher.onDidCreate((uri) => scheduleJava(uri)),
    javaWatcher.onDidChange((uri) => scheduleJava(uri)),
    javaWatcher.onDidDelete((uri) => scheduleJava(uri, true)),
    buildWatcher,
    buildWatcher.onDidCreate(() => scheduleModules()),
    buildWatcher.onDidChange(() => scheduleModules()),
    buildWatcher.onDidDelete(() => scheduleModules()),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      void fullScan(scanner, store, "正在扫描 Spring endpoints…");
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("springEndpointFinder.autoRefresh") && autoRefreshEnabled()) {
        void fullScan(scanner, store, "正在扫描 Spring endpoints…");
      }
    }),
    vscode.commands.registerCommand("springEndpointFinder.show", async () => {
      await vscode.commands.executeCommand(`${VIEW_ID}.focus`);
    }),
    vscode.commands.registerCommand("springEndpointFinder.refresh", () =>
      fullScan(scanner, store, "正在全量扫描 Spring endpoints…"),
    ),
    vscode.commands.registerCommand("springEndpointFinder.search", async () => {
      const value = await vscode.window.showInputBox({
        title: "搜索 Endpoints",
        prompt: "按路径、HTTP 方法、Controller、方法名或模块过滤",
        value: store.filters.query,
        placeHolder: "/api/users 或 GET 或 UserController",
      });
      if (value === undefined) {
        return;
      }
      store.setQuery(value);
    }),
    vscode.commands.registerCommand("springEndpointFinder.filter", async () => {
      const choice = await vscode.window.showQuickPick(
        [
          { label: "按 HTTP 方法", command: "springEndpointFinder.filterMethod" },
          { label: "按模块", command: "springEndpointFinder.filterModule" },
          { label: "按 Controller", command: "springEndpointFinder.filterController" },
        ],
        { title: "筛选 Endpoints" },
      );
      if (choice) {
        await vscode.commands.executeCommand(choice.command);
      }
    }),
    vscode.commands.registerCommand("springEndpointFinder.filterMethod", () => pickMethods(store)),
    vscode.commands.registerCommand("springEndpointFinder.filterModule", () => pickModules(store)),
    vscode.commands.registerCommand("springEndpointFinder.filterController", () => pickControllers(store)),
    vscode.commands.registerCommand("springEndpointFinder.clearFilters", () => store.clearFilters()),
    vscode.commands.registerCommand("springEndpointFinder.copyPath", async (item?: unknown) => {
      const endpoint = extractEndpoint(item);
      if (!endpoint) {
        return;
      }
      await vscode.env.clipboard.writeText(endpoint.path);
    }),
  );

  void fullScan(scanner, store, "正在扫描 Spring endpoints…");
}

export function deactivate(): void {}

async function fullScan(scanner: WorkspaceScanner, store: EndpointStore, title: string): Promise<void> {
  void vscode.commands.executeCommand("setContext", "springEndpointFinder.scanComplete", false);
  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Window, title, cancellable: false },
    async (progress) => {
      let last = 0;
      try {
        await scanner.fullScan((done, total) => {
          const pct = total === 0 ? 100 : Math.floor((Math.min(done, total) / total) * 100);
          progress.report({ increment: Math.max(0, pct - last), message: `${Math.min(done, total)}/${total}` });
          last = pct;
        });
      } finally {
        void vscode.commands.executeCommand("setContext", "springEndpointFinder.scanComplete", true);
      }
      vscode.window.setStatusBarMessage(`Spring Endpoints: 已扫描到 ${store.all().length} 个`, 4000);
    },
  );
}

async function pickMethods(store: EndpointStore): Promise<void> {
  const picked = await vscode.window.showQuickPick(
    HTTP_METHODS.map((method) => ({
      label: method,
      method,
      picked: store.filters.methods.includes(method),
    })),
    { title: "按 HTTP 方法筛选", canPickMany: true },
  );
  if (!picked) {
    return;
  }
  store.setMethodFilter(picked.map((item) => item.method as HttpMethod));
}

async function pickModules(store: EndpointStore): Promise<void> {
  const names = uniqueSorted(store.all().map((endpoint) => endpoint.moduleName));
  if (names.length === 0) {
    void vscode.window.showInformationMessage("当前还没有可筛选的模块。");
    return;
  }
  const picked = await vscode.window.showQuickPick(
    names.map((name) => ({
      label: name,
      picked: store.filters.modules.includes(name),
    })),
    { title: "按模块筛选", canPickMany: true },
  );
  if (!picked) {
    return;
  }
  store.setModuleFilter(picked.map((item) => item.label));
}

async function pickControllers(store: EndpointStore): Promise<void> {
  const names = uniqueSorted(store.all().map((endpoint) => endpoint.className));
  if (names.length === 0) {
    void vscode.window.showInformationMessage("当前还没有可筛选的 Controller。");
    return;
  }
  const picked = await vscode.window.showQuickPick(
    names.map((name) => ({
      label: name,
      picked: store.filters.controllers.includes(name),
    })),
    { title: "按 Controller 筛选", canPickMany: true },
  );
  if (!picked) {
    return;
  }
  store.setControllerFilter(picked.map((item) => item.label));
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

function describeView(store: EndpointStore, filteredCount: number, totalCount: number): string {
  const parts: string[] = [];
  if (store.hasActiveFilters()) {
    parts.push(`${filteredCount}/${totalCount}`);
    const { query, methods, modules, controllers } = store.filters;
    if (query.trim()) {
      parts.push(`“${query.trim()}”`);
    }
    if (methods.length > 0) {
      parts.push(displayMethod(methods));
    }
    if (modules.length > 0) {
      parts.push(modules.join(","));
    }
    if (controllers.length > 0) {
      parts.push(controllers.join(","));
    }
  } else if (totalCount > 0) {
    parts.push(String(totalCount));
  }
  return parts.join(" · ");
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right, undefined, { sensitivity: "base" }));
}
