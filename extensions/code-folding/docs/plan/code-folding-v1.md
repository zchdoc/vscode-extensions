# Code Folding 开发设计 v1

| 项目 | 内容 |
| --- | --- |
| 状态 | 待评审，已按实际使用场景修订 |
| 日期 | 2026-12-07 |
| 扩展目录 | `extensions/code-folding` |
| 参考 | JetBrains Code Folding 截图、VS Code 公开 API 与编辑器实现 |

## 1. 从方法底部折叠

**可以在长方法末尾直接触发折叠，无需先滚到方法顶部。** 扩展可以从光标或鼠标入口定位目标块，再调用 VS Code 折叠该区间。这和「在原生折叠栏的结束行再加一个可点击箭头」是两项能力。公开 API 的 `gutterIconPath` 提供图标装饰，没有为图标绑定点击命令的接口。可用的鼠标入口包括块尾的可选 CodeLens 和行号右键菜单。 [VS Code 折叠命令](https://code.visualstudio.com/api/references/commands#_built-in-commands) · [折叠区间 API](https://code.visualstudio.com/api/references/vscode-api#FoldingRange) · [CodeLens API](https://code.visualstudio.com/api/references/vscode-api#CodeLens) · [VS Code 菜单贡献点](https://code.visualstudio.com/api/references/contribution-points#contributes.menus)

### 现在就能用的原生操作

- **键盘**。将光标放在方法最后几行，按 `Ctrl+Shift+[`（Windows / Linux）或 `Option+Cmd+[`（macOS）。原生命令按光标所在行找最内层可折叠区间。如果方法的闭合行在该区间之外，可能命中外层；此时把光标放回方法体内再操作。 [VS Code 基础编辑](https://code.visualstudio.com/docs/editing/codebasics#_folding) · [折叠区间查找源码](https://github.com/microsoft/vscode/blob/main/src/vs/editor/contrib/folding/browser/foldingRanges.ts)
- **鼠标**。启用 Sticky Scroll（`editor.stickyScroll.enabled`），将 `editor.showFoldingControls` 设为 `always`。方法声明仍固定在编辑器顶部、且对应原生折叠区间的起始行时，可直接点固定声明旁的箭头。 [Sticky Scroll 折叠箭头](https://code.visualstudio.com/updates/v1_82#_sticky-scroll) · [箭头渲染条件](https://github.com/microsoft/vscode/blob/main/src/vs/editor/contrib/stickyScroll/browser/stickyScrollWidget.ts)

### 扩展交互

- **首版主命令** `codeFolding.foldFromEnd`（Code Folding: 从块尾折叠）。用户把光标放在方法最后一条语句、独立的 `}`、标签结束行，或缩进块最后一行，再按一次自定义快捷键。这里的「折叠」只收起目标块。若光标所在行随之隐藏，接受 VS Code 把光标调整到可见行的原生行为。
- **鼠标入口**。建议先验证行号右键菜单能否把实际点击的行和编辑器传给命令，尤其是光标停在其他行或同文件分栏时。想要块尾直接单击，可在长块结尾附近显示可关闭的「折叠此块」CodeLens。CodeLens 会占用编辑器显示空间，也受用户的 CodeLens 设置影响。右键菜单和 CodeLens 均调用同一目标解析逻辑。
- **目标规则**。有明确闭合位置时优先折叠该位置对应的块。光标在块内时，通用规则选择最内层有把握的原生区间。Java 和 JS/TS 可优先用方法或函数的结构信息，处理最后一条语句仍在 `if`、`try` 等内层块的情况。遇到 `} else {`、`} catch (...) {`、一行多个结束符等歧义时，以能确认的列和边界为准，无法确认就跳过。

## 2. 一键折叠和展开全文

**这两项功能 VS Code 已提供。默认是两段快捷键，每项都能重绑成一组组合键。** 这里的「全文」指当前编辑器已识别的所有折叠区间。 [VS Code 默认快捷键](https://code.visualstudio.com/docs/reference/default-keybindings) · [快捷键自定义](https://code.visualstudio.com/docs/configure/keybindings#_keyboard-shortcuts-editor)

| 操作 | 命令 | Windows / Linux 默认快捷键 | macOS 默认快捷键 |
| --- | --- | --- | --- |
| 折叠全部 | `editor.foldAll` | `Ctrl+K`，再按 `Ctrl+0` | `Cmd+K`，再按 `Cmd+0` |
| 展开全部 | `editor.unfoldAll` | `Ctrl+K`，再按 `Ctrl+J` | `Cmd+K`，再按 `Cmd+J` |

- 用户现在即可打开「键盘快捷方式」（Windows 上按 `Ctrl+K`，再按 `Ctrl+S`），按上表的命令 ID 搜索，分别录入一组顺手且无冲突的组合键。
- 扩展复用这两条命令，可在编辑器标题栏提供两个独立的可选按钮，便于只用鼠标时直接操作。按钮按被操作的编辑器和分栏定位。单键在「全折叠」和「全展开」之间自动切换需要可靠的全文折叠状态。VS Code 的 `visibleRanges` 仅描述视口范围，无法告诉扩展视口外每个区间的状态，因此首版采用确定性的两个动作。 [编辑器标题菜单](https://code.visualstudio.com/api/references/contribution-points#contributes.menus) · [TextEditor.visibleRanges](https://code.visualstudio.com/api/references/vscode-api#TextEditor)

## 3. 常用语言的覆盖范围

**两条全文命令通用于能提供折叠区间的编辑器。** 块尾命令采用同一套调用流程，覆盖用户列出的语言。语言服务有结构化区间时优先消费，只有缩进区间时可折叠已识别的范围。每种语言的闭合行、语法变体和提供者差异都要单独验收后再声明支持。 [VS Code 语言折叠策略](https://code.visualstudio.com/api/language-extensions/language-configuration-guide#folding) · [VS Code 语言标识符](https://code.visualstudio.com/docs/languages/identifiers)

| 语言 | 典型块尾 | 验收重点 |
| --- | --- | --- |
| Java | 方法、构造器的 `}`，块内最后一条语句 | 首批重点。验证 Red Hat Java 开启 `java.foldingRange.enabled` 的场景及仅缩进折叠时的降级。内层条件、类终止行和方法终止行应区分 |
| JavaScript、TypeScript（含 JSX / TSX） | 函数、箭头函数、对象和数组的 `}` 或 `]`，以及 JSX 结束标签 | 首批重点。区分 `});`、对象属性、函数末尾与内层块。JSX 单独验证 |
| Vue | SFC 的 `</template>`、`</script>`、`</style>`，以及内部 JS/TS 的块尾 | 需要对实际使用的 Vue 语言扩展验收，单独检查外层标签与内嵌区间是否来自同一文档 |
| JSON / JSONC | 多行对象 `}`、数组 `]` | 验证嵌套、尾逗号和闭合行是否包含在原生区间 |
| YAML | 映射和列表的末行，块标量末行 | 用有效区间和缩进判断。下一项或退格后的下一节属于新范围 |
| Markdown | 标题章节的最后一行、代码围栏的结束行 | 章节以现有范围为准，验证围栏结束标记，避免把下一标题折进上一节 |
| XML | `</tag>` | 验证原生范围是否包含结束标签，区分嵌套同名标签和自闭合标签 |
| SQL | 多行语句、括号块和方言定义的 `END` 等 | 依赖所用扩展及方言。当前范围可用时支持通用操作，精确块尾按实际 SQL 环境验证 |
| Python | `def`、`class` 或缩进块的最后一条语句 | 验证 Pylance 等实际提供者与缩进模式，下一条同级声明不能归入上一块 |
| Go | 函数、方法、结构体的 `}` | 验证实际 Go 扩展提供的范围和仅缩进模式 |
| Rust | `fn`、`impl`、`match`、宏的闭合处 | 验证 rust-analyzer 的区间，区分函数尾和宏边界 |
| C、C++ | 函数或类型的 `}` / `};`、预处理区间末行 | 按实际 C/C++ 扩展验收，覆盖同一行多个边界、预处理和未完成编辑 |
| C# | 方法、属性访问器、类型的 `}`，及 `#endregion` | 区分方法尾和访问器尾，验证表达式体与花括号体的差异 |

Java 和 JS/TS 先验证完整的长方法场景，其余语言都纳入首版兼容检查。只对能从真实样本可靠定位的闭合形式启用专项匹配。后续补适配时仍共用全文命令和块尾折叠流程。

## 4. 技术设计

### 区间选择与执行

1. 按触发入口确定活动文本编辑器，以及目标行列。键盘入口取主光标，鼠标入口必须取点击处。记录编辑器实例、URI、分栏和文档版本。当前折叠关闭、文档缺少区间、或目标不可定位时给出简短提示。
2. 调用 `vscode.executeFoldingRangeProvider` 查询有效范围。先排除越界、单行和同起点的冲突候选。区间采用零基行号，`start` 是保留行，`end` 是最后一行被隐藏的行。命令返回的是根据提供者与设置重新计算的区间，用户手动建立的区域和当前折叠状态并不随结果返回。 [VS Code 内置命令](https://code.visualstudio.com/api/references/commands#_built-in-commands) · [VS Code 区间查询源码](https://github.com/microsoft/vscode/blob/main/src/vs/editor/contrib/folding/browser/folding.ts)
3. 在块尾先解析边界，再匹配原生区间。若提供者将闭合行排除在区间外，要在有成对括号、标签或可信语法范围证据时，用结束于闭合前一行的候选匹配该块。仅凭 `end + 1` 或一行文本以 `}` 结尾都不足以判定。含注释、字符串、内嵌语言或相邻声明的歧义留给语言适配或跳过。
4. 提交前确认活动编辑器、分栏、光标或鼠标上下文和文档版本仍与请求相符。使用 `editor.fold`，传入 `selectionLines: [目标起始行]`、`levels: 1`、`direction: "down"`。显式指定级数和方向可避开原生命令对已折叠区间再次执行时向父区间收起的默认行为。原生动作仍按行查询当前模型，因此同起点、手动区域重叠、提供者结果变化都要在原型阶段验证。 [VS Code 折叠命令参数](https://code.visualstudio.com/api/references/commands#_built-in-commands) · [折叠状态更新源码](https://github.com/microsoft/vscode/blob/main/src/vs/editor/contrib/folding/browser/foldingModel.ts)

首版以现有区间为输入。后续如果确认某类范围系统性缺失，可以按语言加 `FoldingRangeProvider`，并验证与原有提供者和缩进回退的共存。多个 provider 同起点或部分重叠时，宿主可能丢弃某个范围。 [VS Code 多提供者的合并规则](https://code.visualstudio.com/api/references/vscode-api#languages.registerFoldingRangeProvider)

### 仓库落地

- 在 `extensions/code-folding` 下使用独立 pnpm 包，沿用根 TypeScript 配置和现有扩展的本地化与 VSIX 打包方式。兼容验证可从现有扩展的 VS Code `^1.90.0` 基线开始，最终取决于实际使用的 API 与宿主验证。
- 用一个模块负责命令与 UI 入口，一个模块负责解析目标区间。按需读取当前编辑器缓冲区和语言提供者，通过文档版本淘汰旧结果。接收鼠标按钮的异步参数时同时检查目标编辑器和文档版本。

## 5. JetBrains 截图功能的后续安排

| 功能 | 设计安排 |
| --- | --- |
| 文件头、导入、Javadoc / JSDoc、方法体、自定义区域按类别折叠 | 在块尾和全文操作稳定后再做。优先复用现有语法区间。缺少类别或范围时，再验证是否需要本地识别。仅需自动折叠导入时可直接使用 `editor.foldingImportsByDefault` |
| 首次打开时自动折叠 | 作为可选模式。工作区恢复、手动展开、定义或 Endpoint Navigator 跳转优先。公开 API 缺少完整的折叠状态与点击事件，自动模式是否发布取决于实际竞态验证 |
| Java 多行注解、内部类、访问器，JS/TS 对象与数组，Markdown 表格与 front matter，XML/YAML 多行结构 | 可按实际文件样本追加规则。具体边界取决于语言提供者 |
| JSON 键数、首键、YAML 内容摘要 | 可研究装饰或独立预览。装饰无法直接修改原生折叠占位符，`visibleRanges` 也无法证明整个文档的折叠状态，这类增强需单独验证 |
| 单行方法、Markdown 行内链接、XML/HTML 属性、SQL 数字分隔等行内显示 | 超出原生行折叠接口。若日后确有需求，再单独评估装饰或预览的交互代价 |
| 原生折叠栏的底部箭头 | 依赖宿主支持。当前可用设计见第 1 节的快捷键和鼠标入口 |

[JetBrains Code Folding 设置](https://www.jetbrains.com/help/idea/code-folding-settings.html) · [VS Code 自动折叠导入](https://code.visualstudio.com/updates/v1_59#_automatically-fold-imports)

## 6. 开发顺序与验收

1. **先验证长方法**。在桌面版 VS Code 的 Extension Host 中验证 Java 与 JS/TS，覆盖区间结束于 `}` 的上一行、嵌套块、`} else {`、分栏、重复执行和用户手动区域。目标是用户在方法顶部已经滚出视口时，只触发一次就折叠到正确的方法，且未选父块仍展开。
2. **接入全文操作及交互**。验证 Fold All 与 Unfold All 的快捷键等价行为，标题栏按钮只影响对应分栏。验证鼠标入口以点击位置为准。折叠成功会产生正常的视口和光标变化，扩展不额外执行折叠前的导航。
3. **跑完常用语言兼容矩阵**。每种语言至少验证一个多行结构，记录语法提供者及版本、区间是否包含块尾、缩进模式的表现。不存在原生范围或边界有歧义时，应无动作并提示原因。
4. **再评估类别规则和自动折叠**。由实际试用反馈决定先做哪些规则以及是否需要按语言补充 provider。

当前依据官方文档与 VS Code 源码确认了命令、扩展入口和 API 边界。块尾定位效果及多语言兼容矩阵待原型运行验证。

## 7. 待评审问题

1. 块尾主入口更看重按一组键，还是鼠标在闭合行附近直接单击？鼠标入口可优先尝试 CodeLens 或行号右键菜单。
2. 全文操作先按「折叠全部」「展开全部」两个独立动作设计。如果希望用一个快捷键来回切换，需要约定文件处于部分折叠时的下一步。
3. 建议优先拿一个长 Java 方法和一个 Vue 或 TS 文件确认目标块，尤其是闭合行、内层分支和同一行多个结束符的场景。
