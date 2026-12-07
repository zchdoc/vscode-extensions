import { DetectedRange, JetFoldConfig, truncateText } from "../core/types";

interface JsonContainerFrame {
  kind: "object" | "array";
  startLine: number;
  itemCount: number;
  hasSeenValue: boolean;
  expectingKey: boolean;
  pendingKey?: string;
  firstKey?: string;
  firstValue?: string;
  preferredKey?: string;
  preferredValue?: string;
  preferredPriority: number;
}

/**
 * Fault-tolerant single-pass JSON / JSONC scanner that computes JetBrains-style
 * folded summaries (key count, array item count, and first key or preferred id/name key).
 */
export function analyzeJson(
  source: string,
  config: JetFoldConfig["json"],
): DetectedRange[] {
  const ranges: DetectedRange[] = [];
  const stack: JsonContainerFrame[] = [];
  const preferredLower = config.preferredSummaryKeys.map((k) => k.toLowerCase());

  let i = 0;
  let line = 0;
  const len = source.length;

  const peek = (offset = 0): string => source[i + offset] ?? "";
  const advance = (): string => {
    const ch = source[i];
    i += 1;
    if (ch === "\n") {
      line += 1;
    }
    return ch;
  };

  const recordPrimitiveValue = (frame: JsonContainerFrame, displayVal: string): void => {
    if (frame.kind === "array") {
      if (!frame.hasSeenValue) {
        frame.itemCount += 1;
        frame.hasSeenValue = true;
      }
      return;
    }

    if (frame.pendingKey !== undefined) {
      const key = frame.pendingKey;
      frame.pendingKey = undefined;
      if (frame.firstKey === key && frame.firstValue === undefined) {
        frame.firstValue = displayVal;
      }
      const prefIdx = preferredLower.indexOf(key.toLowerCase());
      if (
        prefIdx !== -1 &&
        (prefIdx < frame.preferredPriority ||
          (prefIdx === frame.preferredPriority && frame.preferredKey === key && frame.preferredValue === undefined))
      ) {
        frame.preferredKey = key;
        frame.preferredValue = displayVal;
        frame.preferredPriority = prefIdx;
      }
    }
  };

  while (i < len) {
    const ch = peek();

    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      advance();
      continue;
    }

    // JSONC line comments
    if (ch === "/" && peek(1) === "/") {
      while (i < len && peek() !== "\n") {
        advance();
      }
      continue;
    }

    // JSONC block comments
    if (ch === "/" && peek(1) === "*") {
      advance();
      advance();
      while (i < len) {
        const c = advance();
        if (c === "*" && peek() === "/") {
          advance();
          break;
        }
      }
      continue;
    }

    if (ch === "{") {
      const parent = stack[stack.length - 1];
      if (parent) {
        recordPrimitiveValue(parent, "{...}");
      }
      stack.push({
        kind: "object",
        startLine: line,
        itemCount: 0,
        hasSeenValue: false,
        expectingKey: true,
        preferredPriority: Number.MAX_SAFE_INTEGER,
      });
      advance();
      continue;
    }

    if (ch === "[") {
      const parent = stack[stack.length - 1];
      if (parent) {
        recordPrimitiveValue(parent, "[...]");
      }
      stack.push({
        kind: "array",
        startLine: line,
        itemCount: 0,
        hasSeenValue: false,
        expectingKey: false,
        preferredPriority: Number.MAX_SAFE_INTEGER,
      });
      advance();
      continue;
    }

    if (ch === "}" || ch === "]") {
      const frame = stack.pop();
      const endLine = line;
      advance();
      if (frame && endLine > frame.startLine) {
        const summary = buildJsonSummary(frame, config);
        ranges.push({
          startLine: frame.startLine,
          endLine,
          category: frame.kind === "object" ? "jsonObject" : "jsonArray",
          summary,
        });
      }
      continue;
    }

    if (ch === ",") {
      const top = stack[stack.length - 1];
      if (top) {
        if (top.kind === "object") {
          top.expectingKey = true;
          top.pendingKey = undefined;
        } else {
          top.hasSeenValue = false;
        }
      }
      advance();
      continue;
    }

    if (ch === ":") {
      const top = stack[stack.length - 1];
      if (top && top.kind === "object") {
        top.expectingKey = false;
      }
      advance();
      continue;
    }

    if (ch === '"') {
      const str = readJsonString();
      const top = stack[stack.length - 1];
      if (top) {
        if (top.kind === "object" && top.expectingKey) {
          top.itemCount += 1;
          top.pendingKey = str;
          top.expectingKey = false;
          if (top.firstKey === undefined) {
            top.firstKey = str;
          }
          const prefIdx = preferredLower.indexOf(str.toLowerCase());
          if (prefIdx !== -1 && prefIdx < top.preferredPriority) {
            top.preferredKey = str;
            top.preferredPriority = prefIdx;
          }
        } else {
          recordPrimitiveValue(top, `"${truncateText(str, 24)}"`);
        }
      }
      continue;
    }

    // Numbers, booleans, null
    let raw = "";
    while (i < len && !/[\s,\[\]{}:"]/.test(peek())) {
      raw += advance();
    }
    const top = stack[stack.length - 1];
    if (top && raw) {
      recordPrimitiveValue(top, truncateText(raw, 24));
    }
  }

  return ranges;

  function readJsonString(): string {
    advance(); // opening "
    let result = "";
    while (i < len) {
      const c = advance();
      if (c === "\\") {
        if (i < len) {
          const esc = advance();
          if (esc === "n") {
            result += " ";
          } else {
            result += esc;
          }
        }
        continue;
      }
      if (c === '"') {
        break;
      }
      result += c;
    }
    return result;
  }
}

function buildJsonSummary(
  frame: JsonContainerFrame,
  config: JetFoldConfig["json"],
): string | undefined {
  if (frame.kind === "array") {
    if (!config.showKeyCount) {
      return undefined;
    }
    return `${frame.itemCount} ${frame.itemCount === 1 ? "item" : "items"}`;
  }

  const parts: string[] = [];

  if (config.showFirstKey && frame.firstKey !== undefined) {
    const val = frame.firstValue !== undefined ? `: ${frame.firstValue}` : "";
    parts.push(`${truncateText(frame.firstKey, 20)}${val}`);
  } else if (!config.showFirstKey && frame.preferredKey !== undefined) {
    const val = frame.preferredValue !== undefined ? `: ${frame.preferredValue}` : "";
    parts.push(`${truncateText(frame.preferredKey, 20)}${val}`);
  }

  if (config.showKeyCount) {
    parts.push(`${frame.itemCount} ${frame.itemCount === 1 ? "key" : "keys"}`);
  }

  return parts.length > 0 ? parts.join(" · ") : undefined;
}
