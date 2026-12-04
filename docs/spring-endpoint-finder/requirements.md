# Spring Endpoint Finder 需求文档

> 状态：第一版范围已确认，按此实现。

## 背景

现有插件（如 vscode-spring-endpoints）常见问题：扫描不准、缺少部分注解、结果多为弹窗且无法筛选，以及最关键的一点——点击后无法可靠跳转到对应 Java 方法。一个工程里经常有成百上千个 endpoint，没有筛选几乎不可用。目标是做出接近 IntelliJ IDEA Endpoints 工具窗口的体验（参考 `docs/spring-endpoint-finder/tmp/jetbrains-endpoints-screenshot.png`）。

## 第一版（P0）

- 入口：活动栏面板为主，同时支持命令面板
- 展示：侧边面板默认按完整路径的 ASCII 顺序平铺，支持切换到按模块（多模块时）和 Controller 分组；每行显示 HTTP 方法与路径
- 搜索与筛选：面板内输入即时匹配路径、HTTP 方法、模块、Controller、方法名和 Java 包名；模块、HTTP 方法和 Controller 可多选并组合
- 点击结果跳转到 Java handler 方法定义
- 扫描：`@RestController`、`@Controller`、`@RequestMapping`、`@GetMapping`、`@PostMapping`、`@PutMapping`、`@PatchMapping`、`@DeleteMapping`
- 拼接类级别与方法级别路径；支持 `value` / `path` 以及数组写法；支持 `@RequestMapping(method = …)`
- 同时适用于 Spring Boot 2 与 3（`org.springframework.web.bind.annotation`）
- 仅扫描当前工作区，包含 Maven / Gradle 多模块；不扫描依赖源码；不访问网络
- 默认增量扫描，相关 Java 文件变更后自动刷新；提供手动全量扫描命令
- 不强制依赖 Java 语言服务，基于工作区源码解析

## 稍后（P1 / P2）

- CodeLens：方法正上方的可点击小字（例如 `GET /api/users`）
- WebFlux `RouterFunction`、Kotlin、父类/接口继承映射
- 扫描依赖源码
- IDEA 底部 HTTP Client / OpenAPI / Documentation / Examples 页签
- 从 `application.yml` 读取端口并显示完整 URL（非必须）

## 参考

- https://github.com/lijunjie1991/vscode-spring-endpoints
