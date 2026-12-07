[English](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/endpoint-finder/README.md) | [简体中文](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/endpoint-finder/README.zh-cn.md)

# Endpoint Navigator

Find, filter, and jump to HTTP endpoints in Java Spring projects.

## Features (v1)

- Activity-bar **Spring Endpoints** webview panel lists endpoints flat by full path (ASCII order) by default; switch to module or Controller grouping
- Type in the panel to search path, HTTP method, module, Controller, method name, and Java package in real time
- Multi-select filters for module, HTTP method, and Controller; clear all filters in one click
- Click a result to jump to the handler method, or copy the path. Press ↓ from the search box to move into the list; Enter opens the first visible result
- Command Palette can open the panel, focus search or filters, or run a full rescan
- Recognizes `@RestController` / `@Controller`, `@RequestMapping`, `@GetMapping`, and related mappings, and joins class-level and method-level paths
- Scans the current workspace, including Maven / Gradle multi-module projects; incremental refresh on file changes by default, with a manual full scan
- No network access and no dependency on the Java language server

## Local debugging

From the repository root:

```bash
pnpm install
pnpm --filter endpoint-finder run build
pnpm --filter endpoint-finder run test
```

Open this repository root in VS Code / Cursor, press F5 to launch `Run endpoint-finder`, then open a Spring project workspace (or add that project to the workspace) to see scan results.

## Not included yet

CodeLens, WebFlux `RouterFunction`, Kotlin, dependency-source scanning, and the IDEA-style HTTP Client / OpenAPI tabs at the bottom.
