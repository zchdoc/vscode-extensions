import { DetectedRange, truncateText } from "../core/types";

/**
 * YAML & Kubernetes analyzer:
 * - Kubernetes EnvVar definitions (`- name: FOO` + `value:` / `valueFrom:`)
 * - Kubernetes ExecAction definitions (`exec:` + `command:`)
 * Summaries respect `limitFoldedLength`.
 */
export function analyzeYamlK8s(lines: readonly string[], limitLength: number): DetectedRange[] {
  const ranges: DetectedRange[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    // 1. Kubernetes EnvVar: `- name: SOME_VAR` followed by indented `value:` or `valueFrom:`
    const envMatch = line.match(/^(\s*)-\s+name:\s*(.+?)\s*$/);
    if (envMatch) {
      const baseIndent = envMatch[1].length;
      const envName = stripQuotes(envMatch[2]);
      let end = i;
      let envValue: string | undefined;
      let isEnvVar = false;

      for (let j = i + 1; j < lines.length; j += 1) {
        const nextLine = lines[j];
        const nextTrimmed = nextLine.trim();
        if (!nextTrimmed || nextTrimmed.startsWith("#")) {
          continue;
        }
        const nextIndent = leadingSpaces(nextLine);
        if (nextIndent <= baseIndent) {
          break;
        }
        end = j;
        const valMatch = nextTrimmed.match(/^value:\s*(.*)$/);
        if (valMatch) {
          isEnvVar = true;
          envValue = stripQuotes(valMatch[1]);
        } else if (nextTrimmed.startsWith("valueFrom:")) {
          isEnvVar = true;
          envValue = "<valueFrom>";
        }
      }

      if (isEnvVar && end > i) {
        const rawSummary = envValue !== undefined ? `${envName}=${envValue}` : envName;
        ranges.push({
          startLine: i,
          endLine: end,
          category: "yamlEnvVar",
          provideRange: true,
          summary: truncateText(rawSummary, limitLength),
        });
      }
      continue;
    }

    // 2. Kubernetes ExecAction: `exec:` followed by `command:`
    const execMatch = line.match(/^(\s*)exec:\s*$/);
    if (execMatch) {
      const baseIndent = execMatch[1].length;
      let end = i;
      let sawCommand = false;
      const cmdParts: string[] = [];

      for (let j = i + 1; j < lines.length; j += 1) {
        const nextLine = lines[j];
        const nextTrimmed = nextLine.trim();
        if (!nextTrimmed || nextTrimmed.startsWith("#")) {
          continue;
        }
        const nextIndent = leadingSpaces(nextLine);
        if (nextIndent <= baseIndent) {
          break;
        }
        end = j;
        if (nextTrimmed.startsWith("command:")) {
          sawCommand = true;
          const inlineList = nextTrimmed.slice("command:".length).trim();
          if (inlineList) {
            cmdParts.push(inlineList);
          }
        } else if (sawCommand && nextTrimmed.startsWith("- ")) {
          cmdParts.push(stripQuotes(nextTrimmed.slice(2).trim()));
        }
      }

      if (sawCommand && end > i) {
        const cmdSummary = cmdParts.length > 0 ? cmdParts.join(" ") : "exec";
        ranges.push({
          startLine: i,
          endLine: end,
          category: "yamlExecAction",
          provideRange: true,
          summary: truncateText(cmdSummary, limitLength),
        });
      }
    }
  }

  return ranges;
}

function leadingSpaces(line: string): number {
  let count = 0;
  while (count < line.length && (line[count] === " " || line[count] === "\t")) {
    count += line[count] === "\t" ? 2 : 1;
  }
  return count;
}

function stripQuotes(value: string): string {
  const v = value.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  return v;
}
