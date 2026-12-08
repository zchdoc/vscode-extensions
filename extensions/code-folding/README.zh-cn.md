[English](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/code-folding/README.md) | [简体中文](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/code-folding/README.zh-cn.md)

# Code Folding

从长方法或代码块的闭合行直接折叠，无需滚回块首。通过编辑器标题栏，也可以一键折叠或展开当前文件。

## 快速上手

| 操作 | 使用方式 |
| --- | --- |
| 从块尾折叠 | 把光标放在闭合括号或块内最后一行。Windows / Linux 按 `Ctrl+Alt+]`，macOS 按 `Cmd+Option+Shift+]`。 |
| 用鼠标折叠 | 右键点击闭合行的行号，选择「Code Folding: 从块尾折叠」。命令以右键点击的位置为准。 |
| 折叠或展开全文 | 使用编辑器标题栏的「折叠当前文件全部区域」或「展开当前文件全部区域」。 |

可在「键盘快捷方式」中查看或修改按键。块尾折叠的命令 ID 是 `codeFolding.foldFromEnd`。

## 显示块尾折叠按钮

在 VS Code 设置中选择 `codeFolding.endControlMode`。

| 模式 | 使用方式 |
| --- | --- |
| `codeLens` | 箭头显示在闭合行下方，单击即可折叠。需要启用 `editor.codeLens`。 |
| `inline` | 箭头显示在闭合行内。Windows / Linux 按住 Ctrl 单击，macOS 按住 Cmd 单击，也可以悬停后点提示里的折叠动作。需要启用行内提示。 |
| `off` | 隐藏块尾按钮。默认使用此模式。 |

在 CodeLens 模式下，箭头会尽量和闭合行的缩进对齐。闭合行位于文件末尾且后面没有换行时，可用快捷键或行号菜单折叠。

## 自定义设置

| 设置 | 默认值 | 用途 |
| --- | --- | --- |
| `codeFolding.endCodeLensMinLines` | `20` | 显示块尾按钮所需的最小区间行数，两种模式共用，最小为 2。 |
| `codeFolding.endControlStyle` | `arrow` | 显示箭头，或选择 `text` 显示文字。 |
| `codeFolding.endControlIcon` | `chevron-up` | CodeLens 箭头的 [VS Code 产品图标 ID](https://code.visualstudio.com/api/references/icons-in-labels#icon-listing)。 |
| `codeFolding.endControlText` | `fold from here` | 文字模式的内容和箭头的悬停提示，可填入「从这里折叠」等自定义文字。 |
| `codeFolding.showFileActions` | `true` | 显示标题栏的全文折叠和展开按钮。 |

如果启用过旧设置 `codeFolding.showEndCodeLens`，可以直接设置 `codeFolding.endControlMode` 来选择显示方式。

## 折叠区间

扩展使用 VS Code 和语言扩展提供的折叠区间。可折叠的结构取决于文件类型和折叠策略。闭合位置有歧义时，可以把光标放到块内最后一条语句。同一文件在多个分栏打开时，使用快捷键操作当前分栏。

## 本地开发

从仓库根目录运行 `pnpm install`。在 VS Code 的「运行和调试」中选择 **Run code-folding**，按 F5 启动扩展开发宿主。运行 `pnpm --filter code-folding run package` 生成 VSIX。

[v1 开发设计](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/code-folding/docs/plan/code-folding-v1.md)
