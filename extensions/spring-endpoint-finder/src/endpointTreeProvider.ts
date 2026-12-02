import * as vscode from "vscode";
import type { EndpointStore } from "./endpointStore";
import { displayMethod, type Endpoint, type HttpMethod } from "./types";

export type TreeNode = ModuleNode | ControllerNode | EndpointNode;

export class ModuleNode {
  readonly kind = "module" as const;
  constructor(
    readonly name: string,
    readonly count: number,
  ) {}
}

export class ControllerNode {
  readonly kind = "controller" as const;
  constructor(
    readonly moduleName: string,
    readonly name: string,
    readonly count: number,
  ) {}
}

export class EndpointNode {
  readonly kind = "endpoint" as const;
  constructor(readonly endpoint: Endpoint) {}
}

export class EndpointTreeProvider implements vscode.TreeDataProvider<TreeNode> {
  private readonly emitter = new vscode.EventEmitter<TreeNode | undefined>();
  readonly onDidChangeTreeData = this.emitter.event;

  constructor(private readonly store: EndpointStore) {
    store.onDidChange(() => this.emitter.fire(undefined));
  }

  refresh(): void {
    this.emitter.fire(undefined);
  }

  getTreeItem(element: TreeNode): vscode.TreeItem {
    if (element.kind === "module") {
      const item = new vscode.TreeItem(
        element.name,
        this.expandModules() ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed,
      );
      item.contextValue = "module";
      item.description = String(element.count);
      item.iconPath = new vscode.ThemeIcon("folder");
      item.tooltip = `${element.name}（${element.count} 个 endpoint）`;
      return item;
    }
    if (element.kind === "controller") {
      const item = new vscode.TreeItem(
        element.name,
        this.expandControllers() ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed,
      );
      item.contextValue = "controller";
      item.description = String(element.count);
      item.iconPath = new vscode.ThemeIcon("symbol-class");
      item.tooltip = `${element.name}（${element.count} 个 endpoint）`;
      return item;
    }
    const endpoint = element.endpoint;
    const method = displayMethod(endpoint.httpMethods);
    const item = new vscode.TreeItem(`[${method}] ${endpoint.path}`, vscode.TreeItemCollapsibleState.None);
    item.contextValue = "endpoint";
    item.description = `${endpoint.className}#${endpoint.methodName}`;
    item.iconPath = methodIcon(endpoint.httpMethods);
    item.tooltip = new vscode.MarkdownString(
      [
        `**${method}** \`${endpoint.path}\``,
        "",
        `${endpoint.className}#${endpoint.methodName}`,
        endpoint.packageName ? `\`${endpoint.packageName}\`` : "",
        `模块：${endpoint.moduleName}`,
        `${endpoint.fileFsPath}:${endpoint.startLine + 1}`,
      ]
        .filter((line) => line !== undefined)
        .join("\n"),
    );
    item.command = {
      command: "vscode.open",
      title: "打开 Endpoint",
      arguments: [
        vscode.Uri.parse(endpoint.uriString),
        {
          selection: new vscode.Range(
            endpoint.startLine,
            endpoint.startCharacter,
            endpoint.endLine,
            endpoint.endCharacter,
          ),
        } satisfies vscode.TextDocumentShowOptions,
      ],
    };
    item.resourceUri = vscode.Uri.parse(endpoint.uriString);
    return item;
  }

  getChildren(element?: TreeNode): TreeNode[] {
    const endpoints = this.store.filtered();
    if (!element) {
      const byModule = groupBy(endpoints, (endpoint) => endpoint.moduleName);
      const moduleNames = [...byModule.keys()].sort(compareLabel);
      if (moduleNames.length <= 1) {
        const moduleName = moduleNames[0] ?? "";
        const inModule = byModule.get(moduleName) ?? endpoints;
        const byController = groupBy(inModule, (endpoint) => endpoint.className);
        return [...byController.keys()]
          .sort(compareLabel)
          .map((name) => new ControllerNode(moduleName, name, byController.get(name)?.length ?? 0));
      }
      return moduleNames.map((name) => new ModuleNode(name, byModule.get(name)?.length ?? 0));
    }
    if (element.kind === "module") {
      const inModule = endpoints.filter((endpoint) => endpoint.moduleName === element.name);
      const byController = groupBy(inModule, (endpoint) => endpoint.className);
      return [...byController.keys()]
        .sort(compareLabel)
        .map((name) => new ControllerNode(element.name, name, byController.get(name)?.length ?? 0));
    }
    if (element.kind === "controller") {
      return endpoints
        .filter(
          (endpoint) =>
            endpoint.moduleName === element.moduleName && endpoint.className === element.name,
        )
        .sort((left, right) => {
          const pathCmp = left.path.localeCompare(right.path);
          if (pathCmp !== 0) {
            return pathCmp;
          }
          return displayMethod(left.httpMethods).localeCompare(displayMethod(right.httpMethods));
        })
        .map((endpoint) => new EndpointNode(endpoint));
    }
    return [];
  }

  private expandModules(): boolean {
    return this.store.filtered().length <= 120;
  }

  private expandControllers(): boolean {
    return this.store.filtered().length <= 80;
  }
}

function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const result = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const list = result.get(key);
    if (list) {
      list.push(item);
    } else {
      result.set(key, [item]);
    }
  }
  return result;
}

function compareLabel(left: string, right: string): number {
  return left.localeCompare(right, undefined, { sensitivity: "base" });
}

function methodIcon(methods: HttpMethod[]): vscode.ThemeIcon {
  const key = methods.length === 1 ? methods[0] : "*";
  const colorId =
    {
      GET: "springEndpointFinder.httpGet",
      POST: "springEndpointFinder.httpPost",
      PUT: "springEndpointFinder.httpPut",
      PATCH: "springEndpointFinder.httpPatch",
      DELETE: "springEndpointFinder.httpDelete",
      HEAD: "springEndpointFinder.httpOther",
      OPTIONS: "springEndpointFinder.httpOther",
      TRACE: "springEndpointFinder.httpOther",
      "*": "springEndpointFinder.httpOther",
    }[key] ?? "springEndpointFinder.httpOther";
  return new vscode.ThemeIcon("circle-filled", new vscode.ThemeColor(colorId));
}
