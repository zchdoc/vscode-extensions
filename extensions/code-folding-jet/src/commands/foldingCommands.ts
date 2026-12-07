import * as vscode from "vscode";
import { ConfigManager } from "../config/configManager";
import { DocumentAnalysisCache } from "../core/analysisCache";
import { AutoFoldController, fetchMethodBodyRanges } from "../core/autoFoldController";
import { findEnclosingRangeForLine } from "../core/bottomFoldResolver";
import { BottomFoldMode, FoldCategory } from "../core/types";
import {
  BottomFoldProvider,
  fetchAllFoldingRanges,
  FoldRangeCommandArgs,
} from "../providers/bottomFoldProvider";
import { SettingsPanel } from "../ui/settingsPanel";

interface CategoryPickItem extends vscode.QuickPickItem {
  categories?: FoldCategory[];
  foldLevel?: number;
  isMethodBodies?: boolean;
}

export function registerFoldingCommands(
  context: vscode.ExtensionContext,
  configManager: ConfigManager,
  analysisCache: DocumentAnalysisCache,
  autoFoldController: AutoFoldController,
  bottomFoldProvider: BottomFoldProvider,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand("jetfold.openSettings", () => {
      SettingsPanel.show(configManager, autoFoldController);
    }),

    vscode.commands.registerCommand("jetfold.foldAll", async () => {
      await vscode.commands.executeCommand("editor.foldAll");
    }),

    vscode.commands.registerCommand("jetfold.unfoldAll", async () => {
      await vscode.commands.executeCommand("editor.unfoldAll");
    }),

    vscode.commands.registerCommand("jetfold.foldRangeAt", async (args?: FoldRangeCommandArgs) => {
      if (!args || typeof args.startLine !== "number") {
        return;
      }

      const editor = await resolveTargetEditor(args.uri);
      if (!editor) {
        return;
      }

      await foldLinesAndReveal(
        editor,
        [args.startLine],
        configManager.config.bottomFold.revealHeaderAfterFold,
      );
      bottomFoldProvider.refresh();
    }),

    vscode.commands.registerCommand("jetfold.foldCurrentBlock", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        return;
      }

      const cursorLine = editor.selection.active.line;
      const ranges = await fetchAllFoldingRanges(editor.document, analysisCache);
      const lines = editor.document.getText().split(/\r?\n/);
      const enclosing = findEnclosingRangeForLine(cursorLine, ranges, lines);

      if (enclosing) {
        await foldLinesAndReveal(
          editor,
          [enclosing.startLine],
          configManager.config.bottomFold.revealHeaderAfterFold,
        );
      } else {
        await vscode.commands.executeCommand("editor.fold");
      }
    }),

    vscode.commands.registerCommand("jetfold.applyDefaultFolding", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        return;
      }
      const count = await autoFoldController.applyDefaultFolding(editor);
      vscode.window.setStatusBarMessage(`JetFold: applied default folding (${count} regions)`, 2500);
    }),

    vscode.commands.registerCommand("jetfold.foldByCategory", async () => {
      await runCategoryCommand("fold", analysisCache);
    }),

    vscode.commands.registerCommand("jetfold.unfoldByCategory", async () => {
      await runCategoryCommand("unfold", analysisCache);
    }),

    vscode.commands.registerCommand("jetfold.toggleBottomFoldMode", async () => {
      const current = configManager.config.bottomFold.mode;
      const options: Array<vscode.QuickPickItem & { mode: BottomFoldMode }> = [
        {
          label: "CodeLens (Single-click button at block bottom)",
          description: current === "codelens" ? "Current" : undefined,
          detail: "Left-click directly near the closing brace of long blocks (recommended for mouse).",
          mode: "codelens",
        },
        {
          label: "InlayHint (Trailing badge at closing brace, zero extra height)",
          description: current === "inlayHint" ? "Current" : undefined,
          detail: "Appears inline after `}`; Ctrl/Cmd+Click or hover-click to fold.",
          mode: "inlayHint",
        },
        {
          label: "Both (CodeLens + InlayHint)",
          description: current === "both" ? "Current" : undefined,
          detail: "Show both bottom fold indicators.",
          mode: "both",
        },
        {
          label: "Hover Only (Zero visual footprint)",
          description: current === "hoverOnly" ? "Current" : undefined,
          detail: "Show clickable fold action only when hovering a closing line.",
          mode: "hoverOnly",
        },
        {
          label: "Off",
          description: current === "off" ? "Current" : undefined,
          detail: "Disable bottom-of-block fold controls.",
          mode: "off",
        },
      ];

      const picked = await vscode.window.showQuickPick(options, {
        title: "JetFold: Bottom-of-Block Fold Mode",
        placeHolder: "Choose how bottom-of-block folding controls are displayed",
      });
      if (!picked) {
        return;
      }

      await vscode.workspace
        .getConfiguration("jetfold")
        .update("bottomFold.mode", picked.mode, vscode.ConfigurationTarget.Global);
      vscode.window.setStatusBarMessage(`JetFold: Bottom fold mode → ${picked.mode}`, 2500);
    }),

    vscode.commands.registerCommand("jetfold.toggleInlineFolding", async () => {
      const next = !configManager.config.inline.enabled;
      await vscode.workspace
        .getConfiguration("jetfold")
        .update("inline.enabled", next, vscode.ConfigurationTarget.Global);
      vscode.window.setStatusBarMessage(
        `JetFold: Inline folding ${next ? "enabled" : "disabled"}`,
        2500,
      );
    }),

    vscode.commands.registerCommand("jetfold.toggleFoldingArrows", async () => {
      const editorConfig = vscode.workspace.getConfiguration("editor");
      const current = editorConfig.get<string>("showFoldingControls", "mouseover");
      const picked = await vscode.window.showQuickPick(
        [
          {
            label: "On mouse hover (mouseover)",
            description: current === "mouseover" ? "Current" : undefined,
            value: "mouseover",
          },
          {
            label: "Always show (always)",
            description: current === "always" ? "Current" : undefined,
            value: "always",
          },
          {
            label: "Never show (never)",
            description: current === "never" ? "Current" : undefined,
            value: "never",
          },
        ],
        {
          title: "VS Code Native Gutter Folding Arrows (editor.showFoldingControls)",
          placeHolder: "Choose when gutter folding arrows are shown",
        },
      );
      if (!picked) {
        return;
      }
      await editorConfig.update("showFoldingControls", picked.value, vscode.ConfigurationTarget.Global);
    }),
  );
}

async function resolveTargetEditor(uriStr: string): Promise<vscode.TextEditor | undefined> {
  const active = vscode.window.activeTextEditor;
  if (active && active.document.uri.toString() === uriStr) {
    return active;
  }
  const visible = vscode.window.visibleTextEditors.find(
    (e) => e.document.uri.toString() === uriStr,
  );
  if (visible) {
    await vscode.window.showTextDocument(visible.document, {
      viewColumn: visible.viewColumn,
      preserveFocus: false,
    });
    return visible;
  }
  return active;
}

async function foldLinesAndReveal(
  editor: vscode.TextEditor,
  startLines: number[],
  revealHeader: boolean,
): Promise<void> {
  if (startLines.length === 0) {
    return;
  }
  const firstLine = startLines[0];

  await vscode.commands.executeCommand("editor.fold", {
    levels: 1,
    direction: "down",
    selectionLines: startLines,
  });

  if (revealHeader && firstLine >= 0 && firstLine < editor.document.lineCount) {
    const pos = new vscode.Position(firstLine, 0);
    editor.selection = new vscode.Selection(pos, pos);
    editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  }
}

async function runCategoryCommand(
  action: "fold" | "unfold",
  analysisCache: DocumentAnalysisCache,
): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    return;
  }

  const items: CategoryPickItem[] = [
    { label: "File Header", categories: ["fileHeader"] },
    { label: "Imports / Includes / Uses", categories: ["imports"] },
    { label: "Documentation Comments (Javadoc / JSDoc / Docstring / ///)", categories: ["docComment"] },
    {
      label: "All Comments (Doc + Multiline + Consecutive //)",
      categories: ["fileHeader", "docComment", "multilineComment", "lineCommentSequence"],
    },
    { label: "Custom Folding Regions (<editor-fold>, #region)", categories: ["customRegion"] },
    { label: "Method / Function Bodies", categories: ["methodBody"], isMethodBodies: true },
    { label: "Java: Annotations & JPA @Query", categories: ["javaAnnotation", "jpaQuery"] },
    {
      label: "Java: One-line Methods & Simple Getters/Setters",
      categories: ["javaOneLineMethod", "javaSimpleAccessor"],
    },
    {
      label: "Java: Inner & Anonymous Classes",
      categories: ["javaInnerClass", "javaAnonymousClass"],
    },
    {
      label: "Markdown: Front Matter, Tables, Code Fences & TOC",
      categories: ["markdownFrontMatter", "markdownTable", "markdownCodeFence", "markdownToc"],
    },
    {
      label: "Kubernetes YAML: EnvVar & ExecAction",
      categories: ["yamlEnvVar", "yamlExecAction"],
    },
  ];

  if (action === "fold") {
    items.push(
      { label: "Fold Level 1 (Top-level blocks)", foldLevel: 1 },
      { label: "Fold Level 2 (Methods / nested blocks)", foldLevel: 2 },
      { label: "Fold Level 3", foldLevel: 3 },
    );
  }

  const picked = await vscode.window.showQuickPick(items, {
    title: action === "fold" ? "JetFold: Fold by Category" : "JetFold: Unfold by Category",
    placeHolder: "Select a code category",
  });
  if (!picked) {
    return;
  }

  if (picked.foldLevel !== undefined) {
    await vscode.commands.executeCommand(`editor.foldLevel${picked.foldLevel}`);
    return;
  }

  const analysis = analysisCache.getAnalysis(editor.document);
  const categorySet = new Set(picked.categories ?? []);
  const lineSet = new Set<number>();

  for (const r of analysis.ranges) {
    if (categorySet.has(r.category)) {
      lineSet.add(r.startLine);
    }
  }

  if (picked.isMethodBodies) {
    const symbolMethods = await fetchMethodBodyRanges(editor.document);
    for (const r of symbolMethods) {
      lineSet.add(r.startLine);
    }
  }

  const selectionLines = Array.from(lineSet).sort((a, b) => a - b);
  if (selectionLines.length === 0) {
    vscode.window.setStatusBarMessage(`JetFold: no matching "${picked.label}" regions found`, 2500);
    return;
  }

  await vscode.commands.executeCommand(action === "fold" ? "editor.fold" : "editor.unfold", {
    levels: 1,
    direction: "down",
    selectionLines,
  });
}
