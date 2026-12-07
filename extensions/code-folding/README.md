# Code Folding

在长方法的末尾直接折叠，无需先滚回声明行。也可以从标题栏折叠或展开当前文件的所有原生折叠区域。

## 从块尾折叠

- **键盘**。把光标放在方法末尾的闭合括号或方法体最后一行，按 `Ctrl+Alt+]`（Windows / Linux）或 `Cmd+Option+Shift+]`（macOS）。也可在键盘快捷方式里为 `codeFolding.foldFromEnd` 绑定其他按键。
- **鼠标**。右键点击末尾那一行的行号，选择 **Code Folding: 从块尾折叠**。此入口取右键点击的行，光标可以停在其他位置。
- **直接单击**。打开设置 `codeFolding.showEndCodeLens`，再点击长块末尾附近的 **折叠此块**。至少 20 行的折叠区域才显示此入口，也需要启用 VS Code 的 `editor.codeLens`。

折叠区间来自当前编辑器的语言服务或缩进策略。闭合位置有歧义时，试试块内最后一个代码行。在多个分栏同时打开同一文件时，使用快捷键可直接在当前分栏折叠。

## 折叠或展开整个文件

使用编辑器标题栏的 **折叠当前文件全部区域** 或 **展开当前文件全部区域**。可通过 `codeFolding.showFileActions` 隐藏按钮，或者分别为 `codeFolding.foldAll` 和 `codeFolding.unfoldAll` 绑定快捷键。

## 本地构建

从仓库根目录运行 `pnpm install`。在「运行和调试」中选择 **Run code-folding**，按 F5 打开扩展开发宿主。使用 `pnpm --filter code-folding run package` 可生成 VSIX。

[v1 开发设计](./docs/plan/code-folding-v1.md)
