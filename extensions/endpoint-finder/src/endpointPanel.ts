import * as vscode from "vscode";
import type { EndpointStore } from "./endpointStore";
import { displayMethod, endpointSearchText, HTTP_METHODS, type Endpoint } from "./types";

export const VIEW_ID = "springEndpointFinder.endpoints";

type PanelControl = "search" | "filters" | "methods" | "modules" | "controllers" | "clear";

export class EndpointPanel implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private pendingControl?: PanelControl;
  private endpointsById = new Map<string, Endpoint>();
  private scansInProgress = 0;
  private scanFailed = false;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly store: EndpointStore,
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    const resources = vscode.Uri.joinPath(this.extensionUri, "resources", "endpoints");
    view.webview.options = { enableScripts: true, localResourceRoots: [resources] };

    const messages = view.webview.onDidReceiveMessage(async (message: unknown) => {
      if (!message || typeof message !== "object" || !("type" in message)) {
        return;
      }
      switch (message.type) {
        case "ready":
          this.updateEndpoints();
          this.updateStatus();
          this.sendControl();
          break;
        case "focused":
          if ("target" in message && message.target === this.pendingControl) {
            this.pendingControl = undefined;
          }
          break;
        case "open":
        case "copy": {
          const endpoint = "id" in message && typeof message.id === "string"
            ? this.endpointsById.get(message.id)
            : undefined;
          if (!endpoint) {
            break;
          }
          if (message.type === "copy") {
            await vscode.commands.executeCommand("springEndpointFinder.copyPath", endpoint);
            void view.webview.postMessage({ type: "copied", id: endpoint.id });
          } else {
            await vscode.commands.executeCommand("vscode.open", vscode.Uri.parse(endpoint.uriString), {
              selection: new vscode.Range(
                endpoint.startLine,
                endpoint.startCharacter,
                endpoint.endLine,
                endpoint.endCharacter,
              ),
            } satisfies vscode.TextDocumentShowOptions);
          }
          break;
        }
        case "openFolder":
          await vscode.commands.executeCommand("vscode.openFolder");
          break;
        case "refresh":
          await vscode.commands.executeCommand("springEndpointFinder.refresh");
          break;
      }
    });
    const visibility = view.onDidChangeVisibility(() => {
      if (view.visible) {
        this.updateEndpoints();
        this.updateStatus();
        this.sendControl();
      }
    });
    view.onDidDispose(() => {
      messages.dispose();
      visibility.dispose();
      if (this.view === view) {
        this.view = undefined;
        this.endpointsById.clear();
      }
    });
    view.webview.html = renderPanel(view.webview, resources);
  }

  async focus(target?: PanelControl): Promise<void> {
    if (target) {
      this.pendingControl = target;
    }
    await vscode.commands.executeCommand(VIEW_ID + ".focus");
    this.sendControl();
  }

  updateEndpoints(): void {
    if (!this.view?.visible) {
      return;
    }
    const endpoints = this.store.all();
    this.endpointsById = new Map(endpoints.map((endpoint) => [endpoint.id, endpoint]));
    const rows = [...this.endpointsById.values()].map((endpoint) => ({
      id: endpoint.id,
      path: endpoint.path,
      httpMethods: endpoint.httpMethods,
      method: displayMethod(endpoint.httpMethods),
      moduleName: endpoint.moduleName,
      controller: endpoint.className,
      handler: endpoint.methodName,
      source: endpoint.fileFsPath + ":" + (endpoint.startLine + 1),
      searchText: endpointSearchText(endpoint),
    }));
    void this.view.webview.postMessage({ type: "endpoints", rows, methods: HTTP_METHODS });
  }

  async trackScan(scan: () => Promise<void>): Promise<void> {
    this.scansInProgress += 1;
    this.scanFailed = false;
    this.updateStatus();
    try {
      await scan();
      this.scanFailed = false;
    } catch (error) {
      this.scanFailed = true;
      throw error;
    } finally {
      this.scansInProgress -= 1;
      this.updateStatus();
    }
  }

  private updateStatus(): void {
    if (this.view?.visible) {
      void this.view.webview.postMessage({
        type: "status",
        hasWorkspace: Boolean(vscode.workspace.workspaceFolders?.length),
        scanning: this.scansInProgress > 0,
        failed: this.scanFailed,
      });
    }
  }

  private sendControl(): void {
    if (this.view?.visible && this.pendingControl) {
      void this.view.webview.postMessage({ type: "focus", target: this.pendingControl });
    }
  }
}

function renderPanel(webview: vscode.Webview, resources: vscode.Uri): string {
  const style = webview.asWebviewUri(vscode.Uri.joinPath(resources, "panel.css"));
  const script = webview.asWebviewUri(vscode.Uri.joinPath(resources, "panel.js"));
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src ${webview.cspSource};">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Spring Endpoints</title>
  <link rel="stylesheet" href="${style}">
</head>
<body>
  <header class="controls">
    <div class="search-field">
      <svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="6.8" cy="6.8" r="4.3"/><path d="m10 10 3.5 3.5"/></svg>
      <input id="search" type="search" aria-label="搜索端点" placeholder="搜索路径、方法或 Controller" spellcheck="false" autocomplete="off">
      <button id="clear-search" class="icon-button" type="button" aria-label="清除搜索" title="清除搜索" hidden>
        <svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7"/></svg>
      </button>
    </div>
    <div class="filters" id="filters" role="group" aria-label="筛选端点">
      <button id="clear-filters" class="text-button" type="button" hidden>清除筛选</button>
    </div>
    <section id="filter-options" class="filter-options" aria-label="筛选选项" hidden>
      <div class="filter-heading">
        <span id="filter-label"></span>
        <button id="toggle-filter-all" class="text-button" type="button">全选</button>
      </div>
      <div id="filter-values" class="filter-values"></div>
    </section>
    <div class="result-bar">
      <span id="result-count" role="status"></span>
      <div class="view-modes" role="group" aria-label="结果视图">
        <button type="button" data-mode="flat" aria-pressed="true">平铺</button>
        <button type="button" data-mode="grouped" aria-pressed="false" title="按模块和 Controller 分组">分组</button>
      </div>
    </div>
  </header>
  <main class="results" aria-label="端点搜索结果">
    <div id="empty" class="empty">
      <p id="empty-message" role="status">正在加载端点…</p>
      <button id="empty-action" class="text-button" type="button" hidden></button>
    </div>
    <div id="endpoint-list"></div>
  </main>
  <span id="feedback" class="sr-only" role="status"></span>
  <template id="endpoint-row">
    <div class="endpoint-row">
      <button class="endpoint-open" type="button" data-action="open">
        <span class="method"></span>
        <span class="endpoint-text">
          <span class="endpoint-path"></span>
          <span class="endpoint-meta"></span>
        </span>
      </button>
      <button class="icon-button copy-path" type="button" data-action="copy" aria-label="复制路径" title="复制路径">
        <svg class="icon" viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1"/><path d="M10.5 3H4a1 1 0 0 0-1 1v6.5"/></svg>
      </button>
    </div>
  </template>
  <script src="${script}" defer></script>
</body>
</html>`;
}
