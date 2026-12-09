import { Buffer } from "node:buffer";

/**
 * Pure helper to sanitize and normalize user-supplied SVG markup for safe rendering.
 * Returns `undefined` if the input does not contain a valid `<svg ...>...</svg>` root element.
 */
export function normalizeCustomSvg(rawSvg: string): string | undefined {
  const trimmed = rawSvg.trim();
  if (!trimmed) {
    return undefined;
  }

  // Strip potentially dangerous script tags / inline event handlers, and replace currentColor
  // (which resolves to #000 inside standalone SVG images) with a theme-friendly neutral tone.
  const sanitized = trimmed
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\bcurrentColor\b/g, "#8b949e");

  const svgMatch = sanitized.match(/<svg\b([^>]*)>([\s\S]*?)<\/svg>/i);
  if (!svgMatch) {
    return undefined;
  }

  let attrs = svgMatch[1] ?? "";
  const body = svgMatch[2] ?? "";

  if (!/\bxmlns\s*=/.test(attrs)) {
    attrs += ' xmlns="http://www.w3.org/2000/svg"';
  }
  if (!/\bwidth\s*=/.test(attrs)) {
    attrs += ' width="14"';
  }
  if (!/\bheight\s*=/.test(attrs)) {
    attrs += ' height="14"';
  }

  return `<svg${attrs}>${body}</svg>`;
}

/**
 * Convert raw SVG markup into a Markdown-safe Base64 `data:image/svg+xml;base64,...` URI.
 */
export function svgToDataUri(rawSvg: string): string | undefined {
  const normalized = normalizeCustomSvg(rawSvg);
  if (!normalized) {
    return undefined;
  }
  return `data:image/svg+xml;base64,${Buffer.from(normalized, "utf8").toString("base64")}`;
}
