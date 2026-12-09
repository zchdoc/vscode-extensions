import * as vscode from "vscode";
import { registerFoldingCommands } from "./commands/foldingCommands";
import { ConfigManager } from "./config/configManager";
import { DocumentAnalysisCache } from "./core/analysisCache";
import { AutoFoldController } from "./core/autoFoldController";
import { CustomSvgDecorator } from "./core/customSvgDecorator";
import { InlineFoldDecorator } from "./core/inlineFoldDecorator";
import { LanguageRegistry } from "./core/languageRegistry";
import { FoldSummaryDecorator } from "./core/summaryDecorator";
import { BottomFoldProvider } from "./providers/bottomFoldProvider";
import { CustomFoldingRangeProvider } from "./providers/customFoldingProvider";

const DOCUMENT_SELECTOR: vscode.DocumentSelector = [
  { scheme: "file" },
  { scheme: "untitled" },
  { scheme: "vscode-vfs" },
];

export function activate(context: vscode.ExtensionContext): void {
  const configManager = new ConfigManager();
  const languageRegistry = new LanguageRegistry();
  const analysisCache = new DocumentAnalysisCache(configManager, languageRegistry);
  const customFoldingProvider = new CustomFoldingRangeProvider(analysisCache, configManager);
  const bottomFoldProvider = new BottomFoldProvider(configManager, analysisCache);
  const autoFoldController = new AutoFoldController(configManager, analysisCache);
  const summaryDecorator = new FoldSummaryDecorator(configManager, analysisCache);
  const inlineFoldDecorator = new InlineFoldDecorator(configManager, analysisCache);
  const customSvgDecorator = new CustomSvgDecorator(
    context.globalStorageUri,
    configManager,
    bottomFoldProvider,
  );

  context.subscriptions.push(
    configManager,
    languageRegistry,
    analysisCache,
    customFoldingProvider,
    bottomFoldProvider,
    autoFoldController,
    summaryDecorator,
    inlineFoldDecorator,
    customSvgDecorator,
    languageRegistry.onDidChange(() => {
      summaryDecorator.refreshAllVisibleEditors();
      inlineFoldDecorator.refreshAllVisibleEditors();
      customSvgDecorator.refreshAllVisibleEditors();
    }),
    vscode.languages.registerFoldingRangeProvider(DOCUMENT_SELECTOR, customFoldingProvider),
    vscode.languages.registerCodeLensProvider(DOCUMENT_SELECTOR, bottomFoldProvider),
    vscode.languages.registerInlayHintsProvider(DOCUMENT_SELECTOR, bottomFoldProvider),
    vscode.languages.registerHoverProvider(DOCUMENT_SELECTOR, bottomFoldProvider),
  );

  registerFoldingCommands(
    context,
    configManager,
    analysisCache,
    autoFoldController,
    bottomFoldProvider,
  );

  // Initialize currently open editors
  autoFoldController.initializeActiveEditor();
  summaryDecorator.refreshAllVisibleEditors();
  inlineFoldDecorator.refreshAllVisibleEditors();
  customSvgDecorator.refreshAllVisibleEditors();
}

export function deactivate(): void {
  // All resources are cleaned up via context.subscriptions
}
