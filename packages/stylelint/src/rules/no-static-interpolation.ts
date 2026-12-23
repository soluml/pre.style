import stylelint, { type Rule } from 'stylelint';
import type { Document, Root } from 'postcss';
import { scriptRanges } from '../blocks.ts';
import { declarations, staticKind, type Declarations, type StaticKind } from '../static-values.ts';
import { blockInfo } from '../syntax.ts';

const {
  createPlugin,
  utils: { report, ruleMessages, validateOptions },
} = stylelint;

export const ruleName = 'pre-style/no-static-interpolation';

// Long expressions are shortened in messages.
const show = (expression: string) => {
  const text = expression.replace(/\s+/g, ' ').trim();
  return text.length > 40 ? `${text.slice(0, 39)}…` : text;
};

export const messages = ruleMessages(ruleName, {
  rejected: (expression: string, kind: StaticKind) =>
    kind === 'constant'
      ? `\`\${${show(expression)}}\` never changes, but \`\${…}\` adds pre.style's runtime to your bundle. Write the value in the block, or share it with Sass or a prepended file.`
      : `\`\${${show(expression)}}\` is imported, so it likely never changes, but \`\${…}\` adds pre.style's runtime to your bundle. For constants such as design tokens, use Sass or a prepended file.`,
});

const meta = {
  url: 'https://github.com/soluml/pre.style/tree/main/packages/stylelint#pre-styleno-static-interpolation',
};

// The severity the shareable config gives each problem: constants are
// errors, and imports, which could be values that change, are warnings.
// For `severity` when configuring the rule yourself.
export const staticInterpolationSeverity = (_expression: string, kind: StaticKind) =>
  kind === 'import' ? 'warning' : 'error';

// Declarations for each file's text (or Astro `<script>`), so a file with
// many blocks is parsed once.
const cache = new WeakMap<Document, Map<number, Declarations | null>>();

function declarationsFor(root: Root, file: string, at: number): Declarations | null {
  const document = root.parent as Document | undefined;
  const code = document?.source?.input.css;
  if (document === undefined || code === undefined) return null;
  const block = blockInfo(root)!;
  let source = code;
  let key = 0;
  let name = file;
  if (block.kind === 'component') {
    const range = scriptRanges(code).find(([from, to]) => from <= at && at <= to);
    if (range === undefined) return null;
    source = code.slice(...range);
    key = range[0];
    name = 'script.ts';
  }
  let byKey = cache.get(document);
  if (byKey === undefined) cache.set(document, (byKey = new Map()));
  if (!byKey.has(key)) {
    let found: Declarations | null = null;
    try {
      found = declarations(name, source);
    } catch {
      // Code the parser can't read has no constants to find.
    }
    byKey.set(key, found);
  }
  return byKey.get(key)!;
}

// Reports `${…}` whose value never changes, which loads the runtime for
// nothing: literals and `const`s holding them, and imported values.
const rule: Rule<boolean> = (primary) => {
  return (root, result) => {
    const valid = validateOptions(result, ruleName, { actual: primary, possible: [true] });
    if (!valid) return;
    const file = root.source?.input.file;
    const block = blockInfo(root);
    if (file === undefined || block === undefined || block.kind === 'html') return;
    const expressions = block.found.interpolation?.expressions ?? [];
    if (expressions.length === 0) return;
    const found = declarationsFor(root, file, block.start);
    if (found === null) return;
    for (const expression of expressions) {
      const kind = staticKind(expression.code, found);
      if (kind === null) continue;
      const width = expression.code.includes('\n') ? 1 : Math.max(expression.code.length, 1);
      report({
        ruleName,
        result,
        node: root,
        message: messages.rejected,
        messageArgs: [expression.code, kind],
        start: { line: expression.line, column: expression.column },
        end: { line: expression.line, column: expression.column + width },
      });
    }
  };
};

rule.ruleName = ruleName;
rule.messages = messages;
rule.meta = meta;

export default createPlugin(ruleName, rule);
