# Spring Endpoint Finder

在 Java Spring 项目中查找、筛选 HTTP endpoint，并跳转到对应的 Java 方法定义。

## 功能（第一版）

- 活动栏「Spring Endpoints」面板，按模块 / Controller 分组展示
- 命令面板同样可以打开面板、搜索和全量扫描
- 按路径、HTTP 方法、Controller、方法名搜索；可按 HTTP 方法筛选
- 点击结果跳转到 handler 方法
- 识别 `@RestController` / `@Controller`、`@RequestMapping`、`@GetMapping` 等，并拼接类与方法上的路径
- 扫描当前工作区的 Maven / Gradle 多模块，默认增量更新，文件变更后自动刷新，也可手动全量扫描
- 不访问网络，不依赖 Java 语言服务

## 本地调试

在仓库根目录：

```bash
pnpm install
pnpm --filter spring-endpoint-finder run build
pnpm --filter spring-endpoint-finder run test
```

用 VS Code / Cursor 打开本仓库根目录，按 F5 启动 `Run spring-endpoint-finder`，再打开一个 Spring 项目工作区（或把该项目加入工作区）即可看到扫描结果。

## 暂未包含

CodeLens、WebFlux `RouterFunction`、Kotlin、依赖源码扫描，以及 IDEA 底部的 HTTP Client / OpenAPI 页签。
