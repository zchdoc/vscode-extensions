import * as vscode from "vscode";
import { ConfigManager } from "../config/configManager";
import { AutoFoldController } from "../core/autoFoldController";

interface WebviewUpdateMessage {
  type: "updateSetting" | "updateEditorSetting" | "applyDefaultFolding" | "setScope";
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

    SettingsPanel.currentPanel = new SettingsPanel(panel, configManager, autoFoldController);
  }

  private constructor(
    panel: vscode.WebviewPanel,
    private readonly configManager: ConfigManager,
    private readonly autoFoldController: AutoFoldController,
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

    const state = {
      scope: this.scope,
      hasWorkspace,
      editorShowFoldingControls: editorCfg.get<string>("showFoldingControls", "mouseover"),
      settings: {
        enabled: jetfoldCfg.get("enabled", true),
        autoFoldOnOpen: jetfoldCfg.get("autoFoldOnOpen", true),
        protectCursorOnAutoFold: jetfoldCfg.get("protectCursorOnAutoFold", true),
        "bottomFold.mode": jetfoldCfg.get("bottomFold.mode", "codelens"),
        "bottomFold.position": jetfoldCfg.get("bottomFold.position", "below"),
        "bottomFold.minLines": jetfoldCfg.get("bottomFold.minLines", 2),
        "bottomFold.revealHeaderAfterFold": jetfoldCfg.get("bottomFold.revealHeaderAfterFold", true),
        "bottomFold.showArrow": jetfoldCfg.get("bottomFold.showArrow", true),
        "bottomFold.showLabel": jetfoldCfg.get("bottomFold.showLabel", false),
        "bottomFold.showLineCount": jetfoldCfg.get("bottomFold.showLineCount", true),
        "bottomFold.arrowIcon": jetfoldCfg.get("bottomFold.arrowIcon", "$(fold-up)"),
        "bottomFold.customArrowText": jetfoldCfg.get("bottomFold.customArrowText", "⌃"),
        "bottomFold.customSvg": jetfoldCfg.get("bottomFold.customSvg", ""),
        "bottomFold.customSvgPlacement": jetfoldCfg.get("bottomFold.customSvgPlacement", "afterBrace"),
        "toolbar.showFoldAll": jetfoldCfg.get("toolbar.showFoldAll", true),
        "toolbar.showUnfoldAll": jetfoldCfg.get("toolbar.showUnfoldAll", true),
        "toolbar.showFoldCurrentBlock": jetfoldCfg.get("toolbar.showFoldCurrentBlock", true),
        "toolbar.showFoldByCategory": jetfoldCfg.get("toolbar.showFoldByCategory", false),
        "general.fileHeader": jetfoldCfg.get("general.fileHeader", true),
        "general.imports": jetfoldCfg.get("general.imports", true),
        "general.documentationComments": jetfoldCfg.get("general.documentationComments", false),
        "general.methodBodies": jetfoldCfg.get("general.methodBodies", false),
        "general.customFoldingRegions": jetfoldCfg.get("general.customFoldingRegions", false),
        "general.multilineComments": jetfoldCfg.get("general.multilineComments", false),
        "general.endOfLineCommentsSequence": jetfoldCfg.get("general.endOfLineCommentsSequence", false),
        "java.oneLineMethods": jetfoldCfg.get("java.oneLineMethods", true),
        "java.simplePropertyAccessors": jetfoldCfg.get("java.simplePropertyAccessors", false),
        "java.innerClasses": jetfoldCfg.get("java.innerClasses", false),
        "java.anonymousClasses": jetfoldCfg.get("java.anonymousClasses", false),
        "java.annotations": jetfoldCfg.get("java.annotations", false),
        "java.jpaQueries": jetfoldCfg.get("java.jpaQueries", true),
        "json.showKeyCount": jetfoldCfg.get("json.showKeyCount", true),
        "json.showFirstKey": jetfoldCfg.get("json.showFirstKey", false),
        "markdown.collapseFrontMatter": jetfoldCfg.get("markdown.collapseFrontMatter", true),
        "markdown.collapseTables": jetfoldCfg.get("markdown.collapseTables", false),
        "markdown.collapseCodeFences": jetfoldCfg.get("markdown.collapseCodeFences", false),
        "markdown.collapseToc": jetfoldCfg.get("markdown.collapseToc", true),
        "yaml.limitFoldedLength": jetfoldCfg.get("yaml.limitFoldedLength", 20),
        "kubernetes.envVar": jetfoldCfg.get("kubernetes.envVar", true),
        "kubernetes.execAction": jetfoldCfg.get("kubernetes.execAction", true),
        "summary.enabled": jetfoldCfg.get("summary.enabled", true),
        "summary.showLineCountFallback": jetfoldCfg.get("summary.showLineCountFallback", true),
        "inline.enabled": jetfoldCfg.get("inline.enabled", true),
        "inline.dataUris": jetfoldCfg.get("inline.dataUris", true),
        "inline.markdownLinks": jetfoldCfg.get("inline.markdownLinks", false),
        "inline.htmlStyleAttribute": jetfoldCfg.get("inline.htmlStyleAttribute", false),
        "inline.minLength": jetfoldCfg.get("inline.minLength", 28),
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
      <button id="applyBtn">对当前文件应用默认折叠</button>
    </div>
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
      <span>底部显示内容（自由组合）：</span>
      <label><input type="checkbox" data-key="bottomFold.showArrow" /> 显示折叠箭头</label>
      <label><input type="checkbox" data-key="bottomFold.showLineCount" /> 显示行数</label>
      <label><input type="checkbox" data-key="bottomFold.showLabel" /> 显示方法名 / 首行内容</label>
    </div>

    <div class="row">
      <span>可点击箭头样式（CodeLens / InlayHint）：</span>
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
      <span>自定义 SVG 图标代码（可选，装饰渲染）：</span>
      <select data-key="bottomFold.customSvgPlacement">
        <option value="afterBrace">显示在闭合符 } 右侧</option>
        <option value="gutter">显示在闭合行左侧行号栏（Gutter）</option>
        <option value="off">关闭 SVG 图标</option>
      </select>
      <button type="button" class="secondary" id="insertSampleSvgBtn">填入示例箭头 SVG</button>
      <button type="button" class="secondary" id="clearSvgBtn">清空</button>
    </div>
    <div class="svg-box">
      <textarea data-key="bottomFold.customSvg" id="customSvgInput" placeholder="粘贴 &lt;svg viewBox=&quot;0 0 16 16&quot; ...&gt;...&lt;/svg&gt; 代码，留空则不启用"></textarea>
      <div class="svg-preview-row">
        <span>实时预览：</span>
        <span class="svg-preview" id="svgPreview">—</span>
        <span id="svgStatus" style="color: var(--vscode-descriptionForeground);"></span>
      </div>
    </div>
    <div class="hint">注：VS Code 限制可点击 CodeLens 文本行仅支持 Codicon/字符，无法在 CodeLens 内部嵌 HTML SVG；因此自定义 SVG 会通过编辑器装饰精准渲染在闭合行 } 旁或左侧 Gutter，点击旁边 CodeLens / Hover / 快捷键完成折叠。</div>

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
      <label><input type="checkbox" data-key="toolbar.showFoldCurrentBlock" /> 右上角显示「折叠当前块」</label>
      <label><input type="checkbox" data-key="toolbar.showFoldByCategory" /> 右上角显示「按类别折叠」</label>
    </div>
  </div>

  <div class="section">
    <div class="section-title">Fold by default（打开文件默认折叠）</div>

    <div class="row">
      <label><input type="checkbox" data-key="autoFoldOnOpen" /> 打开文件时自动应用以下默认折叠规则</label>
    </div>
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
    const arrowIconSelect = document.getElementById('arrowIconSelect');
    const customArrowInput = document.getElementById('customArrowInput');
    const customSvgInput = document.getElementById('customSvgInput');
    const svgPreview = document.getElementById('svgPreview');
    const svgStatus = document.getElementById('svgStatus');
    const insertSampleSvgBtn = document.getElementById('insertSampleSvgBtn');
    const clearSvgBtn = document.getElementById('clearSvgBtn');

    const SAMPLE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="#8b949e" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10l4-4 4 4"/></svg>';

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

    insertSampleSvgBtn.addEventListener('click', () => {
      customSvgInput.value = SAMPLE_SVG;
      updateSvgPreview(SAMPLE_SVG);
      vscode.postMessage({ type: 'updateSetting', key: 'bottomFold.customSvg', value: SAMPLE_SVG });
    });

    clearSvgBtn.addEventListener('click', () => {
      customSvgInput.value = '';
      updateSvgPreview('');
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
        vscode.postMessage({ type: 'updateSetting', key, value });
      });
    });

    customSvgInput.addEventListener('input', () => {
      updateSvgPreview(customSvgInput.value);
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
