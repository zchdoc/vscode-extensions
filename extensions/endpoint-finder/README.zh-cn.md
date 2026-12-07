[English](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/endpoint-finder/README.md) | [简体中文](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/endpoint-finder/README.zh-cn.md)

# Endpoint Navigator

在 Java Spring 项目中查找、筛选 HTTP endpoint，并跳转到对应的 Java 方法定义。

## 功能（第一版）

- 活动栏「Spring Endpoints」webview 面板默认按完整路径的 ASCII 顺序平铺，可切换为模块 / Controller 分组
- 在面板内输入即可实时搜索路径、HTTP 方法、模块、Controller、方法名和 Java 包名
- 模块、HTTP 方法和 Controller 筛选支持多选组合，可一键清除
- 点击结果跳到 handler 方法，也可以复制路径。在搜索框按 ↓ 进入列表，按 Enter 打开首条可见结果
- 命令面板可打开面板、聚焦搜索或筛选控件，也可全量扫描
- 识别 `@RestController` / `@Controller`、`@RequestMapping`、`@GetMapping` 等，并拼接类与方法上的路径
- 扫描当前工作区的 Maven / Gradle 多模块，默认增量更新，文件变更后自动刷新，也可手动全量扫描
- 不访问网络，不依赖 Java 语言服务

## 本地调试

在仓库根目录：

```bash
pnpm install
pnpm --filter endpoint-finder run build
pnpm --filter endpoint-finder run test
```

用 VS Code / Cursor 打开本仓库根目录，按 F5 启动 `Run endpoint-finder`，再打开一个 Spring 项目工作区（或把该项目加入工作区）即可看到扫描结果。

## 暂未包含

CodeLens、WebFlux `RouterFunction`、Kotlin、依赖源码扫描，以及 IDEA 底部的 HTTP Client / OpenAPI 页签。
