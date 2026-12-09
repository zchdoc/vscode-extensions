import * as vscode from "vscode";
import { ConfigManager } from "../config/configManager";
import { AutoFoldController } from "../core/autoFoldController";
import { LanguageRegistry } from "../core/languageRegistry";
import { DEFAULT_CONFIG } from "../core/types";

interface WebviewUpdateMessage {
  type:
    | "updateSetting"
    | "updateEditorSetting"
    | "applyDefaultFolding"
    | "selectFoldingLanguage"
    | "setScope";
  key?: string;
  value?: unknown;
  scope?: "global" | "workspace";
}

/**
 * JetBrains-style Code Folding Settings Webview Panel.
 * Reads and writes standard VS Code configuration (`jetfold.*` and `editor.showFoldingControls`).
 */
export class SettingsPanel implements vscode.Disposable {
  private static currentPanel: SettingsPanel | undefined;

  private readonly panel: vscode.WebviewPanel;
  private readonly disposables: vscode.Disposable[] = [];
  private scope: "global" | "workspace" = "global";

  static show(
    configManager: ConfigManager,
    autoFoldController: AutoFoldController,
    languageRegistry: LanguageRegistry,
  ): void {
    if (SettingsPanel.currentPanel) {
      SettingsPanel.currentPanel.panel.reveal(vscode.ViewColumn.Active);
      SettingsPanel.currentPanel.postState();
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      "jetfoldSettings",
      "Code Folding Jet: Settings",
      vscode.ViewColumn.Active,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
      },
    );

    SettingsPanel.currentPanel = new SettingsPanel(
      panel,
      configManager,
      autoFoldController,
      languageRegistry,
    );
  }

  private constructor(
    panel: vscode.WebviewPanel,
    private readonly configManager: ConfigManager,
    private readonly autoFoldController: AutoFoldController,
    private readonly languageRegistry: LanguageRegistry,
  ) {
    this.panel = panel;
    this.panel.webview.html = getSettingsHtml(this.panel.webview);

    this.disposables.push(
      this.panel.onDidDispose(() => {
        SettingsPanel.currentPanel = undefined;
        this.dispose();
      }),
      this.configManager.onDidChange(() => {
        this.postState();
      }),
      this.languageRegistry.onDidChange(() => {
        this.postState();
      }),
      vscode.window.onDidChangeActiveTextEditor(() => {
        this.postState();
      }),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration("editor.showFoldingControls")) {
          this.postState();
        }
      }),
      this.panel.webview.onDidReceiveMessage(async (msg: WebviewUpdateMessage) => {
        await this.handleMessage(msg);
      }),
    );

    this.postState();
  }

  private async handleMessage(msg: WebviewUpdateMessage): Promise<void> {
    if (msg.type === "setScope" && (msg.scope === "global" || msg.scope === "workspace")) {
      this.scope = msg.scope;
      this.postState();
      return;
    }

    if (msg.type === "selectFoldingLanguage") {
      await vscode.commands.executeCommand("jetfold.selectFoldingLanguage");
      return;
    }

    if (msg.type === "applyDefaultFolding") {
      const targetEditor = vscode.window.visibleTextEditors.find(
        (e) => e.document.uri.scheme === "file" || e.document.uri.scheme === "untitled",
      );
      if (targetEditor) {
        await vscode.window.showTextDocument(targetEditor.document, {
          viewColumn: targetEditor.viewColumn,
          preserveFocus: false,
        });
        const count = await this.autoFoldController.applyDefaultFolding(targetEditor);
        vscode.window.setStatusBarMessage(`Code Folding Jet: 已应用默认折叠（${count} 处）`, 2500);
      } else {
        vscode.window.showInformationMessage("请先打开一个代码文件再应用默认折叠。");
      }
      return;
    }

    const target =
      this.scope === "workspace" && vscode.workspace.workspaceFolders?.length
        ? vscode.ConfigurationTarget.Workspace
        : vscode.ConfigurationTarget.Global;

    if (msg.type === "updateEditorSetting" && msg.key) {
      await vscode.workspace.getConfiguration("editor").update(msg.key, msg.value, target);
      return;
    }

    if (msg.type === "updateSetting" && msg.key) {
      await vscode.workspace.getConfiguration("jetfold").update(msg.key, msg.value, target);
    }
  }

  private postState(): void {
    const jetfoldCfg = vscode.workspace.getConfiguration("jetfold");
    const editorCfg = vscode.workspace.getConfiguration("editor");
    const hasWorkspace = Boolean(vscode.workspace.workspaceFolders?.length);

    const targetEditor = vscode.window.visibleTextEditors.find(
      (e) =>
        e.document.uri.scheme === "file" ||
        e.document.uri.scheme === "untitled" ||
        e.document.uri.scheme === "vscode-vfs",
    );
    const activeLangStatus = targetEditor
      ? this.languageRegistry.describeDocumentStrategy(targetEditor.document)
      : undefined;

    const state = {
      scope: this.scope,
      hasWorkspace,
      activeLangStatus,
      editorShowFoldingControls: editorCfg.get<string>("showFoldingControls", "mouseover"),
      settings: {
        enabled: jetfoldCfg.get("enabled", DEFAULT_CONFIG.enabled),
        autoFoldOnOpen: jetfoldCfg.get("autoFoldOnOpen", DEFAULT_CONFIG.autoFoldOnOpen),
        protectCursorOnAutoFold: jetfoldCfg.get(
          "protectCursorOnAutoFold",
          DEFAULT_CONFIG.protectCursorOnAutoFold,
        ),
        "bottomFold.mode": jetfoldCfg.get("bottomFold.mode", DEFAULT_CONFIG.bottomFold.mode),
        "bottomFold.position": jetfoldCfg.get(
          "bottomFold.position",
          DEFAULT_CONFIG.bottomFold.position,
        ),
        "bottomFold.minLines": jetfoldCfg.get(
          "bottomFold.minLines",
          DEFAULT_CONFIG.bottomFold.minLines,
        ),
        "bottomFold.revealHeaderAfterFold": jetfoldCfg.get(
          "bottomFold.revealHeaderAfterFold",
          DEFAULT_CONFIG.bottomFold.revealHeaderAfterFold,
        ),
        "bottomFold.showArrow": jetfoldCfg.get(
          "bottomFold.showArrow",
          DEFAULT_CONFIG.bottomFold.showArrow,
        ),
        "bottomFold.showLabel": jetfoldCfg.get(
          "bottomFold.showLabel",
          DEFAULT_CONFIG.bottomFold.showLabel,
        ),
        "bottomFold.showLineCount": jetfoldCfg.get(
          "bottomFold.showLineCount",
          DEFAULT_CONFIG.bottomFold.showLineCount,
        ),
        "bottomFold.arrowIcon": jetfoldCfg.get(
          "bottomFold.arrowIcon",
          DEFAULT_CONFIG.bottomFold.arrowIcon,
        ),
        "bottomFold.customArrowText": jetfoldCfg.get(
          "bottomFold.customArrowText",
          DEFAULT_CONFIG.bottomFold.customArrowText,
        ),
        "bottomFold.customSvg": jetfoldCfg.get(
          "bottomFold.customSvg",
          DEFAULT_CONFIG.bottomFold.customSvg,
        ),
        "bottomFold.customSvgPlacement": jetfoldCfg.get(
          "bottomFold.customSvgPlacement",
          DEFAULT_CONFIG.bottomFold.customSvgPlacement,
        ),
        "bottomFold.hover.showIcon": jetfoldCfg.get(
          "bottomFold.hover.showIcon",
          DEFAULT_CONFIG.bottomFold.hover.showIcon,
        ),
        "bottomFold.hover.useCustomSvg": jetfoldCfg.get(
          "bottomFold.hover.useCustomSvg",
          DEFAULT_CONFIG.bottomFold.hover.useCustomSvg,
        ),
        "bottomFold.hover.showActionText": jetfoldCfg.get(
          "bottomFold.hover.showActionText",
          DEFAULT_CONFIG.bottomFold.hover.showActionText,
        ),
        "bottomFold.hover.showLabel": jetfoldCfg.get(
          "bottomFold.hover.showLabel",
          DEFAULT_CONFIG.bottomFold.hover.showLabel,
        ),
        "bottomFold.hover.showLineCount": jetfoldCfg.get(
          "bottomFold.hover.showLineCount",
          DEFAULT_CONFIG.bottomFold.hover.showLineCount,
        ),
        "bottomFold.hover.showLineRange": jetfoldCfg.get(
          "bottomFold.hover.showLineRange",
          DEFAULT_CONFIG.bottomFold.hover.showLineRange,
        ),
        "toolbar.showFoldAll": jetfoldCfg.get("toolbar.showFoldAll", true),
        "toolbar.showUnfoldAll": jetfoldCfg.get("toolbar.showUnfoldAll", true),
        "toolbar.showLanguagePicker": jetfoldCfg.get("toolbar.showLanguagePicker", true),
        "toolbar.showFoldCurrentBlock": jetfoldCfg.get("toolbar.showFoldCurrentBlock", true),
        "toolbar.showFoldByCategory": jetfoldCfg.get("toolbar.showFoldByCategory", false),
        "general.fileHeader": jetfoldCfg.get(
          "general.fileHeader",
          DEFAULT_CONFIG.general.fileHeader,
        ),
        "general.imports": jetfoldCfg.get("general.imports", DEFAULT_CONFIG.general.imports),
        "general.documentationComments": jetfoldCfg.get(
          "general.documentationComments",
          DEFAULT_CONFIG.general.documentationComments,
        ),
        "general.methodBodies": jetfoldCfg.get(
          "general.methodBodies",
          DEFAULT_CONFIG.general.methodBodies,
        ),
        "general.customFoldingRegions": jetfoldCfg.get(
          "general.customFoldingRegions",
          DEFAULT_CONFIG.general.customFoldingRegions,
        ),
        "general.multilineComments": jetfoldCfg.get(
          "general.multilineComments",
          DEFAULT_CONFIG.general.multilineComments,
        ),
        "general.endOfLineCommentsSequence": jetfoldCfg.get(
          "general.endOfLineCommentsSequence",
          DEFAULT_CONFIG.general.endOfLineCommentsSequence,
        ),
        "java.oneLineMethods": jetfoldCfg.get(
          "java.oneLineMethods",
          DEFAULT_CONFIG.java.oneLineMethods,
        ),
        "java.simplePropertyAccessors": jetfoldCfg.get(
          "java.simplePropertyAccessors",
          DEFAULT_CONFIG.java.simplePropertyAccessors,
        ),
        "java.innerClasses": jetfoldCfg.get("java.innerClasses", DEFAULT_CONFIG.java.innerClasses),
        "java.anonymousClasses": jetfoldCfg.get(
          "java.anonymousClasses",
          DEFAULT_CONFIG.java.anonymousClasses,
        ),
        "java.annotations": jetfoldCfg.get("java.annotations", DEFAULT_CONFIG.java.annotations),
        "java.jpaQueries": jetfoldCfg.get("java.jpaQueries", DEFAULT_CONFIG.java.jpaQueries),
        "json.showKeyCount": jetfoldCfg.get("json.showKeyCount", DEFAULT_CONFIG.json.showKeyCount),
        "json.showFirstKey": jetfoldCfg.get("json.showFirstKey", DEFAULT_CONFIG.json.showFirstKey),
        "markdown.collapseFrontMatter": jetfoldCfg.get(
          "markdown.collapseFrontMatter",
          DEFAULT_CONFIG.markdown.collapseFrontMatter,
        ),
        "markdown.collapseTables": jetfoldCfg.get(
          "markdown.collapseTables",
          DEFAULT_CONFIG.markdown.collapseTables,
        ),
        "markdown.collapseCodeFences": jetfoldCfg.get(
          "markdown.collapseCodeFences",
          DEFAULT_CONFIG.markdown.collapseCodeFences,
        ),
        "markdown.collapseToc": jetfoldCfg.get(
          "markdown.collapseToc",
          DEFAULT_CONFIG.markdown.collapseToc,
        ),
        "yaml.limitFoldedLength": jetfoldCfg.get(
          "yaml.limitFoldedLength",
          DEFAULT_CONFIG.yaml.limitFoldedLength,
        ),
        "kubernetes.envVar": jetfoldCfg.get(
          "kubernetes.envVar",
          DEFAULT_CONFIG.kubernetes.envVar,
        ),
        "kubernetes.execAction": jetfoldCfg.get(
          "kubernetes.execAction",
          DEFAULT_CONFIG.kubernetes.execAction,
        ),
        "summary.enabled": jetfoldCfg.get("summary.enabled", DEFAULT_CONFIG.summary.enabled),
        "summary.showLineCountFallback": jetfoldCfg.get(
          "summary.showLineCountFallback",
          DEFAULT_CONFIG.summary.showLineCountFallback,
        ),
        "inline.enabled": jetfoldCfg.get("inline.enabled", DEFAULT_CONFIG.inline.enabled),
        "inline.dataUris": jetfoldCfg.get("inline.dataUris", DEFAULT_CONFIG.inline.dataUris),
        "inline.markdownLinks": jetfoldCfg.get(
          "inline.markdownLinks",
          DEFAULT_CONFIG.inline.markdownLinks,
        ),
        "inline.htmlStyleAttribute": jetfoldCfg.get(
          "inline.htmlStyleAttribute",
          DEFAULT_CONFIG.inline.htmlStyleAttribute,
        ),
        "inline.minLength": jetfoldCfg.get("inline.minLength", DEFAULT_CONFIG.inline.minLength),
      },
    };

    void this.panel.webview.postMessage({ type: "state", state });
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}

function getSettingsHtml(webview: vscode.Webview): string {
  const nonce = createNonce();
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src data:;" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Code Folding Jet Settings</title>
  <style>
    :root {
      color-scheme: light dark;
    }
    body {
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      color: var(--vscode-foreground);
      background: var(--vscode-editor-background);
      margin: 0;
      padding: 20px 28px 48px;
      max-width: 860px;
      line-height: 1.5;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      border-bottom: 1px solid var(--vscode-panel-border);
      padding-bottom: 14px;
      margin-bottom: 20px;
      flex-wrap: wrap;
    }
    .header h1 {
      font-size: 18px;
      font-weight: 600;
      margin: 0;
    }
    .breadcrumb {
      font-size: 12px;
      color: var(--vscode-descriptionForeground);
      margin-top: 2px;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    select, input[type="number"], input[type="text"], textarea {
      background: var(--vscode-input-background);
      color: var(--vscode-input-foreground);
      border: 1px solid var(--vscode-input-border);
      border-radius: 4px;
      padding: 4px 8px;
      font-size: 12px;
      font-family: var(--vscode-font-family);
    }
    select {
      background: var(--vscode-dropdown-background);
      color: var(--vscode-dropdown-foreground);
      border-color: var(--vscode-dropdown-border);
    }
    input[type="number"] {
      width: 64px;
    }
    input[type="text"] {
      width: 120px;
    }
    textarea {
      width: 100%;
      max-width: 620px;
      min-height: 68px;
      font-family: var(--vscode-editor-font-family, monospace);
      resize: vertical;
    }
    button {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      border-radius: 4px;
      padding: 5px 12px;
      cursor: pointer;
      font-size: 12px;
    }
    button:hover {
      background: var(--vscode-button-hoverBackground);
    }
    button.secondary {
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
    }
    button.secondary:hover {
      background: var(--vscode-button-secondaryHoverBackground);
    }
    .section {
      margin-bottom: 22px;
    }
    .section-title {
      font-size: 13px;
      font-weight: 600;
      color: var(--vscode-foreground);
      margin: 0 0 10px;
      padding-bottom: 4px;
      border-bottom: 1px solid var(--vscode-widget-border);
    }
    .group {
      margin: 12px 0 16px 8px;
    }
    .group-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--vscode-descriptionForeground);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      margin: 0 0 8px;
    }
    .row {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 7px 0 7px 12px;
      flex-wrap: wrap;
    }
    .row label {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      cursor: pointer;
      user-select: none;
    }
    .hint {
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
      margin: -2px 0 8px 24px;
    }
    .svg-box {
      margin: 6px 0 8px 24px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .svg-preview-row {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 12px;
    }
    .svg-preview {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      border: 1px solid var(--vscode-widget-border);
      border-radius: 4px;
      background: var(--vscode-editorWidget-background);
    }
    .hover-preview-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 9px;
      border: 1px solid var(--vscode-editorHoverWidget-border, var(--vscode-widget-border));
      border-radius: 4px;
      background: var(--vscode-editorHoverWidget-background, var(--vscode-editorWidget-background));
      color: var(--vscode-textLink-foreground);
      font-size: 12px;
    }
    .hover-preview-chip code {
      background: var(--vscode-textCodeBlock-background);
      color: var(--vscode-foreground);
      padding: 1px 4px;
      border-radius: 3px;
      font-size: 11px;
    }
    input[type="checkbox"] {
      accent-color: var(--vscode-focusBorder);
      width: 14px;
      height: 14px;
      margin: 0;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>Code Folding Jet</h1>
      <div class="breadcrumb">Editor &gt; General &gt; Code Folding</div>
    </div>
    <div class="actions">
      <select id="scopeSelect" title="配置保存范围">
        <option value="global">保存到：用户设置 (Global)</option>
        <option value="workspace">保存到：当前工作区 (Workspace)</option>
      </select>
      <button type="button" class="secondary" id="langBtn">切换当前文件折叠语言/策略…</button>
      <button id="applyBtn">对当前文件应用默认折叠</button>
    </div>
  </div>

  <div class="row" id="langBanner" style="margin: 0 0 16px; padding: 8px 12px; border-radius: 5px; border: 1px solid var(--vscode-widget-border); background: var(--vscode-editorWidget-background); font-size: 12px;">
    <span id="langBannerText">正在自动读取 VS Code 右下角文档语言与已安装语言扩展配置…</span>
  </div>

  <div class="section">
    <div class="section-title">底部折叠与外观定制 (Bottom Folding &amp; Appearance)</div>

    <div class="row">
      <label><input type="checkbox" data-key="enabled" /> 启用 Code Folding Jet</label>
    </div>

    <div class="row">
      <span>Show code folding arrows（原生左侧箭头）：</span>
      <select id="editorArrows">
        <option value="mouseover">On mouse hover（悬停显示）</option>
        <option value="always">Always（始终显示）</option>
        <option value="never">Never（隐藏）</option>
      </select>
    </div>

    <div class="row">
      <span>底部折叠模式（Mode）：</span>
      <select data-key="bottomFold.mode">
        <option value="codelens">CodeLens — 块尾单点按钮（左键单点即折）</option>
        <option value="inlayHint">InlayHint — 闭合 } 右侧行内标签（零行高）</option>
        <option value="both">Both — 同时显示两种</option>
        <option value="hoverOnly">Hover Only — 仅悬停闭合行时显示</option>
        <option value="off">Off — 关闭</option>
      </select>
    </div>

    <div class="row">
      <span>对齐位置（相对于结束符号 } ）：</span>
      <select data-key="bottomFold.position">
        <option value="below">正下方（与 } 左对齐，位于结束行之下）</option>
        <option value="above">正上方（与 } 左对齐，位于结束行之上）</option>
      </select>
    </div>

    <div class="row">
      <span>CodeLens / InlayHint 显示内容：</span>
      <label><input type="checkbox" data-key="bottomFold.showArrow" /> 显示折叠箭头</label>
      <label><input type="checkbox" data-key="bottomFold.showLineCount" /> 显示行数</label>
      <label><input type="checkbox" data-key="bottomFold.showLabel" /> 显示方法名 / 首行内容</label>
    </div>

    <div class="row">
      <span>Hover 悬停卡片显示内容（自由组合）：</span>
      <label><input type="checkbox" data-key="bottomFold.hover.showIcon" /> 显示折叠图标</label>
      <label><input type="checkbox" data-key="bottomFold.hover.useCustomSvg" /> 有自定义 SVG 时优先显示 SVG 图标</label>
      <label><input type="checkbox" data-key="bottomFold.hover.showLineCount" /> 显示行数</label>
      <label><input type="checkbox" data-key="bottomFold.hover.showLabel" /> 显示方法名 / 首行内容</label>
      <label><input type="checkbox" data-key="bottomFold.hover.showActionText" /> 显示 "Fold" 文字</label>
      <label><input type="checkbox" data-key="bottomFold.hover.showLineRange" /> 显示起止行号（如 lines 20–32）</label>
    </div>
    <div class="row" style="margin-top: 2px;">
      <span style="font-size: 12px; color: var(--vscode-descriptionForeground);">Hover 实时预览：</span>
      <span class="hover-preview-chip" id="hoverPreviewChip">—</span>
    </div>

    <div class="row">
      <span>箭头图标样式（CodeLens / InlayHint / Hover）：</span>
      <select data-key="bottomFold.arrowIcon" id="arrowIconSelect">
        <option value="$(fold-up)">$(fold-up) 双上折箭头（默认）</option>
        <option value="$(chevron-up)">$(chevron-up) 细上箭头</option>
        <option value="$(triangle-up)">$(triangle-up) 实心上三角</option>
        <option value="$(arrow-up)">$(arrow-up) 向上箭头</option>
        <option value="$(arrow-small-up)">$(arrow-small-up) 紧凑小箭头</option>
        <option value="⌃">⌃ Unicode 折号</option>
        <option value="▲">▲ Unicode 三角</option>
        <option value="↑">↑ Unicode 箭头</option>
        <option value="custom">自定义字符 / Codicon…</option>
      </select>
      <input type="text" data-key="bottomFold.customArrowText" id="customArrowInput" placeholder="如 ⌃ 或 $(fold-up)" />
    </div>

    <div class="row">
      <span>自定义 SVG 图标代码（可选）：</span>
      <select data-key="bottomFold.customSvgPlacement">
        <option value="afterBrace">代码行常驻：闭合符 } 右侧</option>
        <option value="gutter">代码行常驻：左侧行号栏（Gutter）</option>
        <option value="off">不在代码行常驻（可仅在 Hover 弹窗显示或停用）</option>
      </select>
      <button type="button" class="secondary" id="insertSampleSvgBtn">填入示例箭头 SVG</button>
      <button type="button" class="secondary" id="clearSvgBtn">清空</button>
    </div>
    <div class="svg-box">
      <textarea data-key="bottomFold.customSvg" id="customSvgInput" placeholder="粘贴 &lt;svg viewBox=&quot;0 0 16 16&quot; ...&gt;...&lt;/svg&gt; 代码，留空则不启用"></textarea>
      <div class="svg-preview-row">
        <span>SVG 图标预览：</span>
        <span class="svg-preview" id="svgPreview">—</span>
        <span id="svgStatus" style="color: var(--vscode-descriptionForeground);"></span>
      </div>
    </div>
    <div class="hint">注：Hover 悬停模式支持在可点击按钮内直接渲染上方自定义 SVG 图标（比如仅勾选「显示折叠图标」即可实现 Hover 只显示单个自定义 SVG 折叠图标）；若希望平时代码零干扰，可将底部模式设为 <code>Hover Only</code> 并将代码行常驻设为「不在代码行常驻」。</div>

    <div class="row">
      <span>最小折叠代码块行数：</span>
      <input type="number" min="2" max="200" data-key="bottomFold.minLines" />
      <span>行（设为 2 可支持折叠空块如 <code>if () { }</code>）</span>
    </div>

    <div class="row">
      <label><input type="checkbox" data-key="bottomFold.revealHeaderAfterFold" /> 从底部折叠后自动滚动定位到代码块头部</label>
    </div>

    <div class="row">
      <label><input type="checkbox" data-key="toolbar.showFoldAll" /> 右上角显示「全部折叠」</label>
      <label><input type="checkbox" data-key="toolbar.showUnfoldAll" /> 右上角显示「全部展开」</label>
      <label><input type="checkbox" data-key="toolbar.showLanguagePicker" /> 右上角显示「选择折叠语言/策略」（全部展开右侧）</label>
      <label><input type="checkbox" data-key="toolbar.showFoldCurrentBlock" /> 右上角显示「折叠当前块」</label>
      <label><input type="checkbox" data-key="toolbar.showFoldByCategory" /> 右上角显示「按类别折叠」</label>
    </div>
  </div>

  <div class="section">
    <div class="section-title">Fold by default（打开文件默认折叠）</div>

    <div class="row">
      <label><input type="checkbox" data-key="autoFoldOnOpen" /> 打开文件时自动应用以下默认折叠规则（默认关闭，按需开启）</label>
    </div>
    <div class="hint" id="autoFoldHint">默认不开启任何打开文件自动折叠项；若您勾选下方规则并希望在打开文件时自动触发，请同时勾选上方总开关（也可随时点击右上角「对当前文件应用默认折叠」手动触发）。</div>
    <div class="row">
      <label><input type="checkbox" data-key="protectCursorOnAutoFold" /> 保护当前光标所在代码块（转到定义时不折起目标方法）</label>
    </div>

    <div class="group">
      <div class="group-title">General（全语言通用）</div>
      <div class="row"><label><input type="checkbox" data-key="general.fileHeader" /> File header（文件头注释）</label></div>
      <div class="row"><label><input type="checkbox" data-key="general.imports" /> Imports（导入/引用块）</label></div>
      <div class="row"><label><input type="checkbox" data-key="general.documentationComments" /> Documentation comments（Javadoc / JSDoc / Docstring / ///）</label></div>
      <div class="row"><label><input type="checkbox" data-key="general.methodBodies" /> Method bodies（方法/函数体）</label></div>
      <div class="row"><label><input type="checkbox" data-key="general.customFoldingRegions" /> Custom folding regions（&lt;editor-fold&gt; / #region）</label></div>
      <div class="row"><label><input type="checkbox" data-key="general.multilineComments" /> Multiline comments（普通多行注释）</label></div>
      <div class="row"><label><input type="checkbox" data-key="general.endOfLineCommentsSequence" /> End of line comments sequence（连续单行注释）</label></div>
    </div>

    <div class="group">
      <div class="group-title">Java &amp; JPA QL</div>
      <div class="row"><label><input type="checkbox" data-key="java.oneLineMethods" /> One-line methods（单语句方法）</label></div>
      <div class="row"><label><input type="checkbox" data-key="java.simplePropertyAccessors" /> Simple property accessors（简单 Getter / Setter）</label></div>
      <div class="row"><label><input type="checkbox" data-key="java.innerClasses" /> Inner classes（内部类/接口/枚举/record）</label></div>
      <div class="row"><label><input type="checkbox" data-key="java.anonymousClasses" /> Anonymous classes（匿名内部类）</label></div>
      <div class="row"><label><input type="checkbox" data-key="java.annotations" /> Annotations（多行注解与连续堆叠注解块）</label></div>
      <div class="row"><label><input type="checkbox" data-key="java.jpaQueries" /> JPA Queries（多行 @Query 注解）</label></div>
    </div>

    <div class="group">
      <div class="group-title">JSON &amp; Folded Summary（折叠后行尾摘要）</div>
      <div class="row"><label><input type="checkbox" data-key="summary.enabled" /> 启用折叠行尾摘要增强</label></div>
      <div class="row"><label><input type="checkbox" data-key="summary.showLineCountFallback" /> 普通代码块折叠后显示隐藏行数（如 ⟨ 24 lines ⟩）</label></div>
      <div class="row"><label><input type="checkbox" data-key="json.showKeyCount" /> Show key count in folded JSON（显示 key/元素数量）</label></div>
      <div class="row"><label><input type="checkbox" data-key="json.showFirstKey" /> Show the first key in folded JSON（始终显示首 key；否则优先展示 id / name / title）</label></div>
    </div>

    <div class="group">
      <div class="group-title">Markdown</div>
      <div class="row"><label><input type="checkbox" data-key="markdown.collapseFrontMatter" /> Collapse front matter</label></div>
      <div class="row"><label><input type="checkbox" data-key="markdown.collapseTables" /> Collapse tables</label></div>
      <div class="row"><label><input type="checkbox" data-key="markdown.collapseCodeFences" /> Collapse code fences</label></div>
      <div class="row"><label><input type="checkbox" data-key="markdown.collapseToc" /> Collapse table of contents</label></div>
    </div>

    <div class="group">
      <div class="group-title">Kubernetes &amp; YAML</div>
      <div class="row"><label><input type="checkbox" data-key="kubernetes.envVar" /> EnvVar definitions in YAML files</label></div>
      <div class="row"><label><input type="checkbox" data-key="kubernetes.execAction" /> ExecAction definitions in YAML files</label></div>
      <div class="row">
        <span>Limit folded keys and values to</span>
        <input type="number" min="8" max="120" data-key="yaml.limitFoldedLength" />
        <span>characters</span>
      </div>
    </div>

    <div class="group">
      <div class="group-title">Inline Folding（光标感知行内折叠）</div>
      <div class="row"><label><input type="checkbox" data-key="inline.enabled" /> 启用行内折叠（光标进入该行时自动展开）</label></div>
      <div class="row"><label><input type="checkbox" data-key="inline.dataUris" /> Data URIs（base64 长串）</label></div>
      <div class="row"><label><input type="checkbox" data-key="inline.markdownLinks" /> Markdown links（长链接 URL）</label></div>
      <div class="row"><label><input type="checkbox" data-key="inline.htmlStyleAttribute" /> HTML / Vue 'style' attribute</label></div>
      <div class="row">
        <span>最小折叠字符长度：</span>
        <input type="number" min="10" max="200" data-key="inline.minLength" />
      </div>
    </div>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const scopeSelect = document.getElementById('scopeSelect');
    const editorArrows = document.getElementById('editorArrows');
    const applyBtn = document.getElementById('applyBtn');
    const langBtn = document.getElementById('langBtn');
    const langBannerText = document.getElementById('langBannerText');
    const arrowIconSelect = document.getElementById('arrowIconSelect');
    const customArrowInput = document.getElementById('customArrowInput');
    const customSvgInput = document.getElementById('customSvgInput');
    const svgPreview = document.getElementById('svgPreview');
    const svgStatus = document.getElementById('svgStatus');
    const insertSampleSvgBtn = document.getElementById('insertSampleSvgBtn');
    const clearSvgBtn = document.getElementById('clearSvgBtn');
    const hoverPreviewChip = document.getElementById('hoverPreviewChip');

    const SAMPLE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="#8b949e" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10l4-4 4 4"/></svg>';

    const CODICON_PREVIEW = {
      '$(fold-up)': '︽',
      '$(chevron-up)': '︿',
      '$(triangle-up)': '▲',
      '$(arrow-up)': '↑',
      '$(arrow-small-up)': '▴',
    };

    function getChecked(key) {
      const el = document.querySelector('[data-key="' + key + '"]');
      return Boolean(el && el.checked);
    }

    function updateHoverPreview() {
      if (!hoverPreviewChip) return;
      hoverPreviewChip.innerHTML = '';

      const showIcon = getChecked('bottomFold.hover.showIcon');
      const useCustomSvg = getChecked('bottomFold.hover.useCustomSvg');
      const showActionText = getChecked('bottomFold.hover.showActionText');
      const showLabel = getChecked('bottomFold.hover.showLabel');
      const showLineCount = getChecked('bottomFold.hover.showLineCount');
      const showLineRange = getChecked('bottomFold.hover.showLineRange');

      const rawSvg = (customSvgInput.value || '').trim().replace(/\\bcurrentColor\\b/g, '#8b949e');
      const hasValidSvg = /<svg\\b[\\s\\S]*<\\/svg>/i.test(rawSvg);
      const rawArrow = arrowIconSelect.value === 'custom'
        ? (customArrowInput.value.trim() || '⌃')
        : (arrowIconSelect.value || '$(fold-up)');
      const displayArrow = CODICON_PREVIEW[rawArrow] || rawArrow;

      const appendIcon = () => {
        if (useCustomSvg && hasValidSvg) {
          const img = document.createElement('img');
          img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(rawSvg);
          img.width = 14;
          img.height = 14;
          hoverPreviewChip.appendChild(img);
        } else {
          const span = document.createElement('span');
          span.textContent = displayArrow;
          hoverPreviewChip.appendChild(span);
        }
      };

      let added = 0;
      if (showIcon) {
        appendIcon();
        added++;
      }
      if (showActionText) {
        const s = document.createElement('span');
        s.textContent = 'Fold';
        hoverPreviewChip.appendChild(s);
        added++;
      }
      if (showLabel) {
        const c = document.createElement('code');
        c.textContent = 'function Add-ZchStartupMark';
        hoverPreviewChip.appendChild(c);
        added++;
      }

      const meta = [];
      if (showLineRange) meta.push('lines 20–32');
      if (showLineCount) meta.push('13 lines');
      if (meta.length > 0) {
        const m = document.createElement('span');
        m.textContent = (showActionText || showLabel) ? '(' + meta.join(', ') + ')' : meta.join(', ');
        hoverPreviewChip.appendChild(m);
        added++;
      }

      if (added === 0) {
        appendIcon();
      }
    }

    function updateCustomArrowVisibility() {
      customArrowInput.style.display = arrowIconSelect.value === 'custom' ? 'inline-block' : 'none';
    }

    function updateSvgPreview(raw) {
      const text = (raw || '').trim();
      if (!text) {
        svgPreview.textContent = '—';
        svgStatus.textContent = '未设置自定义 SVG';
        return;
      }
      if (!/<svg\\b[\\s\\S]*<\\/svg>/i.test(text)) {
        svgPreview.textContent = '!';
        svgStatus.textContent = '请输入有效的 <svg>...</svg> 代码';
        return;
      }
      const dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
      svgPreview.innerHTML = '';
      const img = document.createElement('img');
      img.src = dataUrl;
      img.width = 16;
      img.height = 16;
      svgPreview.appendChild(img);
      svgStatus.textContent = 'SVG 有效，已同步到编辑器';
    }

    scopeSelect.addEventListener('change', () => {
      vscode.postMessage({ type: 'setScope', scope: scopeSelect.value });
    });

    editorArrows.addEventListener('change', () => {
      vscode.postMessage({
        type: 'updateEditorSetting',
        key: 'showFoldingControls',
        value: editorArrows.value,
      });
    });

    applyBtn.addEventListener('click', () => {
      vscode.postMessage({ type: 'applyDefaultFolding' });
    });

    langBtn.addEventListener('click', () => {
      vscode.postMessage({ type: 'selectFoldingLanguage' });
    });

    insertSampleSvgBtn.addEventListener('click', () => {
      customSvgInput.value = SAMPLE_SVG;
      updateSvgPreview(SAMPLE_SVG);
      updateHoverPreview();
      vscode.postMessage({ type: 'updateSetting', key: 'bottomFold.customSvg', value: SAMPLE_SVG });
    });

    clearSvgBtn.addEventListener('click', () => {
      customSvgInput.value = '';
      updateSvgPreview('');
      updateHoverPreview();
      vscode.postMessage({ type: 'updateSetting', key: 'bottomFold.customSvg', value: '' });
    });

    document.querySelectorAll('[data-key]').forEach((el) => {
      const key = el.getAttribute('data-key');
      const eventName = el.tagName === 'TEXTAREA' ? 'change' : 'change';
      el.addEventListener(eventName, () => {
        let value;
        if (el.type === 'checkbox') {
          value = el.checked;
        } else if (el.type === 'number') {
          const parsed = Number(el.value);
          if (!Number.isFinite(parsed)) return;
          value = parsed;
        } else {
          value = el.value;
        }
        if (key === 'bottomFold.arrowIcon') {
          updateCustomArrowVisibility();
        }
        if (key === 'bottomFold.customSvg') {
          updateSvgPreview(value);
        }
        updateHoverPreview();
        vscode.postMessage({ type: 'updateSetting', key, value });
      });
    });

    customSvgInput.addEventListener('input', () => {
      updateSvgPreview(customSvgInput.value);
      updateHoverPreview();
    });

    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (msg.type !== 'state') return;
      const { state } = msg;

      scopeSelect.value = state.scope;
      const wsOpt = scopeSelect.querySelector('option[value="workspace"]');
      if (wsOpt) wsOpt.disabled = !state.hasWorkspace;

      editorArrows.value = state.editorShowFoldingControls || 'mouseover';

      document.querySelectorAll('[data-key]').forEach((el) => {
        const key = el.getAttribute('data-key');
        const val = state.settings[key];
        if (el.type === 'checkbox') {
          el.checked = Boolean(val);
        } else if (val !== undefined) {
          el.value = String(val);
        }
      });

      updateCustomArrowVisibility();
      updateSvgPreview(state.settings['bottomFold.customSvg']);
      updateHoverPreview();

      if (langBannerText) {
        if (state.activeLangStatus) {
          const s = state.activeLangStatus;
          langBannerText.textContent = s.isOverridden
            ? '当前打开文件 VS Code 语言：' + s.detectedName + ' (' + s.detectedId + ')  |  已手动指定折叠策略：' + s.effectiveName + ' → ' + s.strategySummary
            : '当前打开文件 VS Code 语言：' + s.detectedName + ' (' + s.detectedId + ')  |  自动生效策略：' + s.strategySummary;
        } else {
          langBannerText.textContent = '默认自动读取 VS Code 右下角识别语言，并动态解析所有已安装扩展的语法配置；您也可随时点击右上角 { } 图标手动切换当前文件折叠策略。';
        }
      }
    });
  </script>
</body>
</html>`;
}

function createNonce(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let result = "";
  for (let i = 0; i < 24; i += 1) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}
