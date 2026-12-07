import * as vscode from "vscode";

const functionLanguages = new Set([
  "java",
  "javascript",
  "javascriptreact",
  "typescript",
  "typescriptreact",
]);

const bracketLanguages = new Set([
  ...functionLanguages,
  "c",
  "cpp",
  "csharp",
  "go",
  "json",
  "jsonc",
  "rust",
  "vue",
]);

const tagLanguages = new Set(["html", "xml", "vue", "javascriptreact", "typescriptreact"]);

interface Footer {
  kind: "bracket" | "tag" | "fence";
  position: vscode.Position;
  endCharacter: number;
  marker: string;
  requiresSyntax?: boolean;
}

export async function readFoldingRanges(document: vscode.TextDocument): Promise<vscode.FoldingRange[]> {
  const provided = await vscode.commands.executeCommand<vscode.FoldingRange[]>(
    "vscode.executeFoldingRangeProvider",
    document.uri,
  );
  const byStart = new Map<number, vscode.FoldingRange | null>();
  for (const range of provided ?? []) {
    if (range.start < 0 || range.end >= document.lineCount || range.start >= range.end) {
      continue;
    }
    const previous = byStart.get(range.start);
    if (previous === undefined) {
      byStart.set(range.start, range);
    } else if (previous && previous.end !== range.end) {
      byStart.set(range.start, null);
    }
  }
  return [...byStart.values()]
    .filter((range): range is vscode.FoldingRange => range !== null)
    .sort((left, right) => right.start - left.start);
}

export async function findFoldingTarget(
  document: vscode.TextDocument,
  ranges: readonly vscode.FoldingRange[],
  position: vscode.Position,
  hasColumn: boolean,
): Promise<vscode.FoldingRange | undefined> {
  const line = document.lineAt(position.line);
  if (line.isEmptyOrWhitespace) {
    return undefined;
  }

  const footer = readFooter(document.languageId, line, position.character, hasColumn);
  if (footer === null) {
    return undefined;
  }
  if (footer) {
    return findFooterTarget(document, ranges, footer);
  }

  const enclosing = ranges.find((range) => range.start <= line.lineNumber && range.end >= line.lineNumber);
  if (!enclosing || !functionLanguages.has(document.languageId)) {
    return enclosing;
  }

  // A final statement can still be inside an if or try block. Prefer the
  // enclosing function if only closing braces follow that statement.
  const tail = lastConsecutiveClosure(document, position.line);
  if (tail === position.line) {
    return enclosing;
  }
  return (await findFunctionTarget(document, ranges, position, tail)) ?? enclosing;
}

function readFooter(
  language: string,
  line: vscode.TextLine,
  column: number,
  hasColumn: boolean,
): Footer | null | undefined {
  const first = line.firstNonWhitespaceCharacterIndex;
  const text = line.text.slice(first);

  if (tagLanguages.has(language) && text.startsWith("</")) {
    const tag = /^<\/([A-Za-z_][\w:.-]*|)\s*>\s*$/.exec(text);
    if (!tag) {
      return null;
    }
    return {
      kind: "tag",
      position: new vscode.Position(line.lineNumber, first),
      endCharacter: first + text.trimEnd().length,
      marker: tag[1],
    };
  }

  if (language === "markdown") {
    const fence = /^(\x60{3,}|~{3,})\s*$/.exec(text);
    if (fence) {
      return {
        kind: "fence",
        position: new vscode.Position(line.lineNumber, first),
        endCharacter: first + fence[1].length,
        marker: fence[1],
      };
    }
  }

  if (!bracketLanguages.has(language) || !/^[}\])]/.test(text)) {
    return undefined;
  }
  // A line like "} else {" is shared by two blocks. Folding by line alone
  // cannot reliably preserve the other block's opening line.
  const suffix = /^([}\])](?:[ \t]*[}\])])*)\s*[,;]?\s*(?:\/\/.*|\/\*(?:[^*]|\*(?!\/))*\*\/\s*)?$/.exec(text);
  if (!suffix) {
    return null;
  }
  const tokens = [...suffix[1].matchAll(/[}\])]/g)].map((match) => ({
    marker: match[0],
    column: first + (match.index ?? 0),
  }));
  const structural = tokens.filter((token) => token.marker !== ")");
  const atColumn = hasColumn ? tokens.find((token) => token.column === column) : undefined;
  const chosen = structural.length === 1
    ? structural[0]
    : atColumn ?? (tokens.length === 1 ? tokens[0] : undefined);
  if (!chosen) {
    return null;
  }
  return {
    kind: "bracket",
    position: new vscode.Position(line.lineNumber, chosen.column),
    endCharacter: chosen.column + 1,
    marker: chosen.marker,
    requiresSyntax: structural.length > 1,
  };
}

async function findFooterTarget(
  document: vscode.TextDocument,
  ranges: readonly vscode.FoldingRange[],
  footer: Footer,
): Promise<vscode.FoldingRange | undefined> {
  const line = footer.position.line;
  const candidates = ranges.filter((range) => range.start < line && endsAtLine(range, line));
  if (footer.kind === "fence") {
    const startingHere = ranges.find((range) => range.start === line);
    return startingHere ?? candidates.find((range) => {
      const start = document.lineAt(range.start).text.trimStart();
      return start.startsWith(footer.marker[0].repeat(3))
        && !start.startsWith(footer.marker[0].repeat(footer.marker.length + 1));
    });
  }

  const eligible = candidates.filter((range) => footer.kind !== "tag" || startsWithTag(document, range.start, footer.marker));
  if (eligible.length === 0) {
    return undefined;
  }

  const [selection, callable] = await Promise.all([
    findSelectionTarget(document, eligible, footer),
    footer.marker === "}" && functionLanguages.has(document.languageId)
      ? findFunctionTarget(document, eligible, footer.position, line, footer)
      : undefined,
  ]);
  if (selection || callable) {
    return eligible.find((range) => range === selection || range === callable);
  }

  // A single native range ending on the delimiter is enough when no
  // neighboring range competes for the same closing line.
  if (!footer.requiresSyntax && eligible.length === 1 && eligible[0].end === line) {
    return eligible[0];
  }
  return undefined;
}

function startsWithTag(document: vscode.TextDocument, line: number, name: string): boolean {
  const opening = /^\s*<([A-Za-z_][\w:.-]*|)(?=[\s>])/.exec(document.lineAt(line).text);
  return opening?.[1] === name;
}

async function findSelectionTarget(
  document: vscode.TextDocument,
  candidates: readonly vscode.FoldingRange[],
  footer: Footer,
): Promise<vscode.FoldingRange | undefined> {
  const text = document.lineAt(footer.position.line).text;
  const selections = await vscode.commands.executeCommand<vscode.SelectionRange[]>(
    "vscode.executeSelectionRangeProvider",
    document.uri,
    [footer.position],
  ).then(undefined, () => undefined);
  for (let selection = selections?.[0]; selection; selection = selection.parent) {
    const { start, end } = selection.range;
    const minEnd = footer.kind === "tag" ? footer.endCharacter : footer.position.character;
    if (end.line !== footer.position.line || end.character < minEnd) {
      continue;
    }
    if (text.slice(footer.endCharacter, end.character).trim().length > 0) {
      continue;
    }
    const match = candidates.find((range) => range.start === start.line);
    if (match) {
      return match;
    }
  }
  return undefined;
}

function endsAtLine(range: vscode.FoldingRange, line: number): boolean {
  return range.end === line || range.end === line - 1;
}

function lastConsecutiveClosure(document: vscode.TextDocument, fromLine: number): number {
  let last = fromLine;
  for (let lineNumber = fromLine + 1; lineNumber < document.lineCount; lineNumber++) {
    const line = document.lineAt(lineNumber);
    if (line.isEmptyOrWhitespace) {
      continue;
    }
    const footer = readFooter(document.languageId, line, 0, false);
    if (footer?.kind !== "bracket" || footer.marker !== "}") {
      break;
    }
    last = lineNumber;
  }
  return last;
}

async function findFunctionTarget(
  document: vscode.TextDocument,
  ranges: readonly vscode.FoldingRange[],
  position: vscode.Position,
  lastLine: number,
  footer?: Footer,
): Promise<vscode.FoldingRange | undefined> {
  const footerText = footer && document.lineAt(footer.position.line).text;
  const symbols = await vscode.commands.executeCommand<(vscode.DocumentSymbol | vscode.SymbolInformation)[]>(
    "vscode.executeDocumentSymbolProvider",
    document.uri,
  ).then(undefined, () => undefined);
  const pending = [...(symbols ?? [])];
  let best: vscode.FoldingRange | undefined;
  while (pending.length) {
    const symbol = pending.pop();
    if (!symbol || !("selectionRange" in symbol) || !symbol.range.contains(position)) {
      continue;
    }
    pending.push(...symbol.children);
    if (symbol.kind !== vscode.SymbolKind.Method
      && symbol.kind !== vscode.SymbolKind.Function
      && symbol.kind !== vscode.SymbolKind.Constructor) {
      continue;
    }
    const { end } = symbol.range;
    const endLine = end.character === 0 ? end.line - 1 : end.line;
    if (endLine < position.line || endLine > lastLine) {
      continue;
    }
    if (footer && footerText !== undefined) {
      const endColumn = end.character || footerText.length;
      if (endLine !== footer.position.line || endColumn < footer.endCharacter
        || !/^[\s),;]*$/.test(footerText.slice(footer.endCharacter, endColumn))) {
        continue;
      }
    }
    const candidate = ranges.find((range) =>
      (range.start === symbol.selectionRange.start.line || range.start === symbol.range.start.line)
      && endsAtLine(range, endLine));
    if (candidate && (!best || candidate.start > best.start)) {
      best = candidate;
    }
  }
  return best;
}
