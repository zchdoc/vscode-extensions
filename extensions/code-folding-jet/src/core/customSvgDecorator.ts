import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { ConfigManager } from "../config/configManager";
import { BottomFoldProvider } from "../providers/bottomFoldProvider";
import { normalizeCustomSvg } from "./svgUtils";

/**
 * Renders user-supplied custom SVG code as a crisp editor decoration on closing lines
 * (`afterBrace` right beside `}`, or `gutter` in the left gutter on the closing line).
 */
export class CustomSvgDecorator implements vscode.Disposable {
  private decorationType: vscode.TextEditorDecorationType | undefined;
  private lastSvgKey = "";
  private svgFileUri: vscode.Uri | undefined;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly storageUri: vscode.Uri,
    private readonly configManager: ConfigManager,
    private readonly bottomFoldProvider: BottomFoldProvider,
  ) {
    this.disposables.push(
      configManager.onDidChange(() => {
        this.rebuildDecorationType();
        this.refreshAllVisibleEditors();
      }),
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        if (editor) {
          this.scheduleUpdate(editor);
        }
      }),
      vscode.workspace.onDidChangeTextDocument((e) => {
        for (const editor of vscode.window.visibleTextEditors) {
          if (editor.document === e.document) {
            this.scheduleUpdate(editor);
          }
        }
      }),
    );

    this.rebuildDecorationType();
  }

  refreshAllVisibleEditors(): void {
    for (const editor of vscode.window.visibleTextEditors) {
      void this.updateEditor(editor);
    }
  }

  private rebuildDecorationType(): void {
    const cfg = this.configManager.config;
    const placement = cfg.bottomFold.customSvgPlacement;
    const normalized =
      cfg.enabled && cfg.bottomFold.mode !== "off" && placement !== "off"
        ? normalizeCustomSvg(cfg.bottomFold.customSvg)
        : undefined;

    const key = normalized ? `${placement}::${normalized}` : "";
    if (key === this.lastSvgKey) {
      return;
    }

    // Clear old decorations first
    if (this.decorationType) {
      for (const editor of vscode.window.visibleTextEditors) {
        editor.setDecorations(this.decorationType, []);
      }
      this.decorationType.dispose();
      this.decorationType = undefined;
    }

    this.lastSvgKey = key;
    if (!normalized) {
      this.svgFileUri = undefined;
      return;
    }

    try {
      fs.mkdirSync(this.storageUri.fsPath, { recursive: true });
      const filePath = path.join(this.storageUri.fsPath, "custom-bottom-arrow.svg");
      fs.writeFileSync(filePath, normalized, "utf8");
      this.svgFileUri = vscode.Uri.file(filePath);
    } catch {
      this.svgFileUri = undefined;
      return;
    }

    if (placement === "gutter") {
      this.decorationType = vscode.window.createTextEditorDecorationType({
        gutterIconPath: this.svgFileUri,
        gutterIconSize: "14px",
      });
    } else {
      this.decorationType = vscode.window.createTextEditorDecorationType({
        after: {
          contentIconPath: this.svgFileUri,
          margin: "0 0 0 6px",
          width: "14px",
          height: "14px",
        },
      });
    }
  }

  private scheduleUpdate(editor: vscode.TextEditor): void {
    const key = editor.document.uri.toString();
    const existing = this.timers.get(key);
    if (existing) {
      clearTimeout(existing);
    }
    const timer = setTimeout(() => {
      this.timers.delete(key);
      if (vscode.window.visibleTextEditors.includes(editor)) {
        void this.updateEditor(editor);
      }
    }, 100);
    this.timers.set(key, timer);
  }

  private async updateEditor(editor: vscode.TextEditor): Promise<void> {
    if (!this.decorationType) {
      return;
    }
    const targets = await this.bottomFoldProvider.getTargets(editor.document);
    if (!this.decorationType || !vscode.window.visibleTextEditors.includes(editor)) {
      return;
    }

    const placement = this.configManager.config.bottomFold.customSvgPlacement;
    const ranges: vscode.Range[] = [];

    for (const target of targets) {
      if (target.closingLine >= editor.document.lineCount) {
        continue;
      }
      if (placement === "gutter") {
        ranges.push(new vscode.Range(target.closingLine, 0, target.closingLine, 0));
      } else {
        const lineLen = editor.document.lineAt(target.closingLine).text.length;
        ranges.push(new vscode.Range(target.closingLine, lineLen, target.closingLine, lineLen));
      }
    }

    editor.setDecorations(this.decorationType, ranges);
  }

  dispose(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    if (this.decorationType) {
      this.decorationType.dispose();
      this.decorationType = undefined;
    }
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
