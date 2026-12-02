# packages

存放多个 VS Code 插件共用的库，而不是某个插件自己的业务代码。

| 包名 | 说明 |
| --- | --- |
| `@code-vscode/shared` | 通用工具与类型的占位包，后续按需拆分更多包 |

新增共享包时，在 `packages/<name>/` 下创建独立 `package.json` 与 `tsconfig.json`（继承根目录 `tsconfig.base.json`），然后在仓库根目录执行 `pnpm install`。
