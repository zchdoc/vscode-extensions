/**
 * Pure helper to sanitize and normalize user-supplied SVG markup for safe rendering.
 * Returns `undefined` if the input does not contain a valid `<svg ...>...</svg>` root element.
 */
export function normalizeCustomSvg(rawSvg: string): string | undefined {
  const trimmed = rawSvg.trim();
  if (!trimmed) {
    return undefined;
  }

  // Strip potentially dangerous script tags / inline event handlers
  const sanitized = trimmed
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");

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
