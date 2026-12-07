import { InlineFoldItem, JetFoldConfig } from "../core/types";

const DATA_URI_REGEX = /data:[a-zA-Z0-9/+.-]+;base64,([A-Za-z0-9+/=_-]+)/g;
const MARKDOWN_LINK_REGEX = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
const HTML_STYLE_REGEX = /\bstyle\s*=\s*(["'])([^"']+)\1/g;

const MARKUP_OR_UI_LANGUAGES = new Set([
  "html",
  "xml",
  "vue",
  "svelte",
  "javascriptreact",
  "typescriptreact",
  "markdown",
]);

/**
 * Lightweight, high-precision inline folding analyzer:
 * - Base64 Data URIs (all languages)
 * - Markdown link URLs (markdown)
 * - HTML / Vue / JSX `style="..."` attributes
 */
export function analyzeInlineFolds(
  lines: readonly string[],
  languageId: string,
  config: JetFoldConfig["inline"],
): InlineFoldItem[] {
  if (!config.enabled) {
    return [];
  }

  const items: InlineFoldItem[] = [];
  const lang = languageId.toLowerCase();
  const minLen = Math.max(10, config.minLength);
  let insideMarkdownFence = false;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const line = lines[lineIdx];

    if (lang === "markdown") {
      const trimmed = line.trim();
      if (/^(`{3,}|~{3,})/.test(trimmed)) {
        insideMarkdownFence = !insideMarkdownFence;
        continue;
      }
    }

    // 1. Base64 Data URIs
    if (config.dataUris && line.includes(";base64,")) {
      DATA_URI_REGEX.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = DATA_URI_REGEX.exec(line)) !== null) {
        const payload = match[1];
        if (payload.length >= minLen) {
          const payloadStart = match.index + match[0].length - payload.length;
          items.push({
            line: lineIdx,
            startChar: payloadStart,
            endChar: payloadStart + payload.length,
            placeholder: "…",
            kind: "dataUri",
          });
        }
      }
    }

    // 2. Markdown link URLs (skip inside fenced code blocks)
    if (config.markdownLinks && lang === "markdown" && !insideMarkdownFence && line.includes("](")) {
      MARKDOWN_LINK_REGEX.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = MARKDOWN_LINK_REGEX.exec(line)) !== null) {
        const url = match[2];
        if (url.length >= minLen) {
          const urlStart = match.index + match[0].indexOf(`(${url})`) + 1;
          items.push({
            line: lineIdx,
            startChar: urlStart,
            endChar: urlStart + url.length,
            placeholder: "…",
            kind: "markdownLink",
          });
        }
      }
    }

    // 3. HTML / Vue / JSX style="..." attributes
    if (
      config.htmlStyleAttribute &&
      MARKUP_OR_UI_LANGUAGES.has(lang) &&
      line.includes("style")
    ) {
      HTML_STYLE_REGEX.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = HTML_STYLE_REGEX.exec(line)) !== null) {
        const styleContent = match[2];
        if (styleContent.length >= minLen) {
          const contentStart = match.index + match[0].indexOf(styleContent);
          items.push({
            line: lineIdx,
            startChar: contentStart,
            endChar: contentStart + styleContent.length,
            placeholder: "…",
            kind: "htmlStyle",
          });
        }
      }
    }
  }

  return items;
}
