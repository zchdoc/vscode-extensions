[English](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/code-folding/README.md) | [简体中文](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/code-folding/README.zh-cn.md)

# Code Folding

Fold a long method or code block from its closing line without scrolling back to the top. Collapse or expand the whole file from the editor toolbar.

## Quick start

| Action | How to use it |
| --- | --- |
| Fold from the block end | Place the cursor on the closing brace or the last line of the block. Press `Ctrl+Alt+]` on Windows or Linux, or `Cmd+Option+Shift+]` on macOS. |
| Fold with the mouse | Right-click the closing line number and choose **Code Folding: Fold from Block End**. The command uses the line you clicked. |
| Fold or unfold the file | Use **Fold All in Current File** or **Unfold All in Current File** in the editor title bar. |

View or change the shortcuts in VS Code's Keyboard Shortcuts editor. The block-end command ID is `codeFolding.foldFromEnd`.

## Show a fold button at the block end

Set `codeFolding.endControlMode` in VS Code settings.

| Mode | Behavior |
| --- | --- |
| `codeLens` | Shows an arrow below the closing line. Click once to fold. Requires `editor.codeLens`. |
| `inline` | Shows an arrow on the closing line. Use Ctrl-click on Windows or Linux, Cmd-click on macOS, or click the action in its hover. Requires inlay hints. |
| `off` | Hides the block-end button. This is the default. |

In CodeLens mode, the arrow follows the closing line's indentation where possible. If the closing line is the last line of the file and has no trailing newline, use the keyboard shortcut or the line-number menu.

## Customize

| Setting | Default | What it controls |
| --- | --- | --- |
| `codeFolding.endCodeLensMinLines` | `20` | The minimum length of a range that shows a block-end button. Applies to both modes and accepts values of 2 or higher. |
| `codeFolding.endControlStyle` | `arrow` | Choose an arrow or select `text` to display a label. |
| `codeFolding.endControlIcon` | `chevron-up` | The [VS Code product icon ID](https://code.visualstudio.com/api/references/icons-in-labels#icon-listing) used for the CodeLens arrow. |
| `codeFolding.endControlText` | `fold from here` | Label used in text mode and in the arrow's hover. You can use any language. |
| `codeFolding.showFileActions` | `true` | Shows the fold-all and unfold-all buttons in the title bar. |

If you enabled the older `codeFolding.showEndCodeLens` setting, choose an explicit `codeFolding.endControlMode` to control the display.

## Folding ranges

Code Folding uses the ranges reported by VS Code and language extensions. Available ranges depend on the file type and folding strategy. If a closing line is ambiguous, try the last statement inside the block. If the same file is open in two editor groups, use the keyboard command to fold in the active group.

## Local development

Run `pnpm install` from the repository root. In VS Code, choose **Run code-folding** in Run and Debug and press F5. Run `pnpm --filter code-folding run package` to build a VSIX.

[v1 development plan](https://github.com/zchdoc/vscode-extensions/blob/main/extensions/code-folding/docs/plan/code-folding-v1.md)
