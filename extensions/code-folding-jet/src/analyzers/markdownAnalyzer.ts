import { DetectedRange } from "../core/types";

const TABLE_SEP_REGEX = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/;
const TOC_HEADING_REGEX = /^(#{1,6})\s+(?:table of contents|contents|toc|目录)\s*$/i;
const TOC_COMMENT_OPEN = /^<!--\s*TOC\b/i;
const TOC_COMMENT_CLOSE = /^<!--\s*\/TOC\s*-->/i;

/**
 * Markdown structural analyzer:
 * - Front matter (--- ... --- or +++ ... +++)
 * - Code fences (``` or ~~~) with language & line count summary
 * - Pipe tables with row count summary
 * - Table of Contents (<!-- TOC --> or ## Table of Contents / ## 目录)
 */
export function analyzeMarkdown(lines: readonly string[]): DetectedRange[] {
  const ranges: DetectedRange[] = [];
  if (lines.length === 0) {
    return ranges;
  }

  let startIndex = 0;

  // 1. Front matter at very top of document
  const firstTrimmed = lines[0].trim();
  if (firstTrimmed === "---" || firstTrimmed === "+++") {
    for (let i = 1; i < lines.length; i += 1) {
      if (lines[i].trim() === firstTrimmed) {
        ranges.push({
          startLine: 0,
          endLine: i,
          category: "markdownFrontMatter",
          provideRange: true,
          summary: `front matter · ${i - 1} lines`,
        });
        startIndex = i + 1;
        break;
      }
    }
  }

  // 2. Scan code fences, tables, and TOC
  let i = startIndex;
  while (i < lines.length) {
    const trimmed = lines[i].trim();

    // Code fence
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const markerChar = fenceMatch[1][0];
      const markerLen = fenceMatch[1].length;
      const lang = fenceMatch[2].trim().split(/\s+/)[0] || "code";
      let end = -1;
      for (let j = i + 1; j < lines.length; j += 1) {
        const closeTrimmed = lines[j].trim();
        if (
          closeTrimmed.startsWith(markerChar.repeat(markerLen)) &&
          /^[`~]+$/.test(closeTrimmed)
        ) {
          end = j;
          break;
        }
      }
      if (end > i) {
        const innerLines = Math.max(0, end - i - 1);
        ranges.push({
          startLine: i,
          endLine: end,
          category: "markdownCodeFence",
          summary: `${lang} · ${innerLines} lines`,
        });
        i = end + 1;
        continue;
      }
    }

    // Comment-delimited TOC
    if (TOC_COMMENT_OPEN.test(trimmed)) {
      for (let j = i + 1; j < lines.length; j += 1) {
        if (TOC_COMMENT_CLOSE.test(lines[j].trim())) {
          if (j > i) {
            ranges.push({
              startLine: i,
              endLine: j,
              category: "markdownToc",
              provideRange: true,
              summary: "TOC",
            });
          }
          i = j;
          break;
        }
      }
      i += 1;
      continue;
    }

    // Heading-based TOC
    const tocHeading = trimmed.match(TOC_HEADING_REGEX);
    if (tocHeading) {
      const level = tocHeading[1].length;
      let end = i;
      for (let j = i + 1; j < lines.length; j += 1) {
        const nextHeading = lines[j].trim().match(/^(#{1,6})\s+/);
        if (nextHeading && nextHeading[1].length <= level) {
          break;
        }
        if (lines[j].trim() !== "") {
          end = j;
        }
      }
      if (end > i) {
        ranges.push({
          startLine: i,
          endLine: end,
          category: "markdownToc",
          provideRange: true,
          summary: "TOC",
        });
      }
      i += 1;
      continue;
    }

    // Pipe table (header row + separator row + 1+ body rows)
    if (
      i + 1 < lines.length &&
      lines[i].includes("|") &&
      TABLE_SEP_REGEX.test(lines[i + 1])
    ) {
      let end = i + 1;
      while (end + 1 < lines.length && lines[end + 1].includes("|") && lines[end + 1].trim() !== "") {
        end += 1;
      }
      if (end > i) {
        const dataRows = Math.max(0, end - (i + 1));
        ranges.push({
          startLine: i,
          endLine: end,
          category: "markdownTable",
          provideRange: true,
          summary: `table · ${dataRows} rows`,
        });
        i = end + 1;
        continue;
      }
    }

    i += 1;
  }

  return ranges;
}
