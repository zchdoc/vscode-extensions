# VS Code 插件合集

这是个人自研 VS Code 插件的 monorepo。以后所有 VS Code 插件都放在这个仓库里，公共代码放进 `packages/`。

当前仓库位于 `E:\code_zch\code_vscode\vscode-extensions`。`code_vscode` 是与 `code_frontend`、`code_python` 同级的生态目录；本目录是其中的插件合集项目。

## 目录说明

```text
vscode-extensions/
├── extensions/          # 每个 VS Code 插件一个子目录
│   └── endpoint-finder/
├── packages/            # 跨插件共享库
│   └── shared/
├── docs/                # 需求与设计文档
│   └── endpoint-finder/
├── package.json         # pnpm workspace 根配置与统一脚本
├── pnpm-workspace.yaml
└── tsconfig.base.json   # 各包共享的 TypeScript 配置
```

- `extensions/`：发布给 VS Code 的扩展，一个文件夹对应一个扩展
- `packages/`：不被单独发布到 Marketplace 的共享代码
- `docs/`：需求与设计，先写文档再写功能

## 环境

- Node.js >= 20（本机当前为 v24）
- 包管理器：pnpm 12（请不要用 npm / yarn 安装依赖）

## 常用命令

在仓库根目录执行：

```bash
pnpm install
pnpm build
pnpm test
pnpm watch
pnpm --filter endpoint-finder run build
pnpm --filter endpoint-finder run package
```

用 VS Code / Cursor 打开本仓库根目录后，按 F5 可调试 `endpoint-finder`。调试时建议在 Extension Host 中再打开一个 Spring 项目，以便查看扫描结果并验证跳转。

## 如何新增一个插件

1. 在 `extensions/<extension-name>/` 创建插件（可参考 `extensions/endpoint-finder/`）
2. 编写该插件的 `package.json` 和 `tsconfig.json`（`extends` 根目录的 `tsconfig.base.json`）
3. 在 `docs/<extension-name>/requirements.md` 写下需求，讨论确认后再实现功能
4. 如需调试，在 `.vscode/launch.json` 增加对应的 Extension Host 配置
5. 回到仓库根目录执行 `pnpm install` 和 `pnpm build`

插件目录名使用 kebab-case，例如 `endpoint-finder`。

## 当前插件

| 插件 | 状态 | 说明 |
| --- | --- | --- |
| [endpoint-finder](./extensions/endpoint-finder) | 第一版可用 | 查找、筛选 Java Spring 项目中的 HTTP endpoint，并跳转到处理方法。需求见 [docs](./docs/endpoint-finder/requirements.md) |
| [code-folding](./extensions/code-folding) | v1 | 从代码块末尾折叠，以及一键折叠或展开当前文件 |
