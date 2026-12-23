import stylelint, { type Rule } from 'stylelint';
import type { Rule as CssRule } from 'postcss';
import { createCompiler, PreStyleError, type Lang } from '@pre.style/core/compiler';
import { packageOptions } from '../package-options.ts';
import { isStylesheet } from '../stylesheets.ts';

const {
  createPlugin,
  utils: { report, ruleMessages, validateOptions },
} = stylelint;

export const ruleName = 'pre-style/no-marker-only-class';

export const messages = ruleMessages(ruleName, {
  rejected: (name: string) =>
    `\`.${name}\` has no styles of its own. It's only in compound selectors, so its export applies nothing unless the element also has the other class. Use it together with that class, or give it styles of its own.`,
});

const meta = {
  url: 'https://github.com/soluml/pre.style/tree/main/packages/stylelint#pre-styleno-marker-only-class',
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Reports classes a stylesheet file exports only as a marker (`b` in
// `.a.b { … }`, with no rules of its own), which do nothing on their own.
const rule: Rule<boolean> = (primary) => {
  return async (root, result) => {
    const valid = validateOptions(result, ruleName, { actual: primary, possible: [true] });
    if (!valid) return;
    const file = root.source?.input.file;
    const lang = (root.raws as { preStyleLang?: Lang }).preStyleLang;
    if (file === undefined || lang === undefined || !isStylesheet(file)) return;

    const compiler = await createCompiler(packageOptions(file));
    let names: string[];
    try {
      names = compiler.markerOnlyClasses({ code: root.source!.input.css, lang, file });
    } catch (error) {
      // `pre-style/compile` reports the file's errors.
      if (error instanceof PreStyleError) return;
      throw error;
    }

    for (const name of names) {
      // The class's first appearance in a selector, such as `.b` in `.a.b`
      // or `&.b`.
      const pattern = new RegExp(`\\.${escape(name)}(?![\\w-]|\\\\)`);
      let owner: CssRule | undefined;
      let match: RegExpExecArray | null = null;
      root.walkRules((candidate) => {
        const head = candidate.toString();
        match = pattern.exec(head.slice(0, head.indexOf('{')));
        if (match === null) return;
        owner = candidate;
        return false;
      });
      const problem = { ruleName, result, message: messages.rejected, messageArgs: [name] };
      if (owner !== undefined && match !== null) {
        const { index } = match as RegExpExecArray;
        report({ ...problem, node: owner, index, endIndex: index + name.length + 1 });
      } else
        report({
          ...problem,
          node: root,
          start: { line: 1, column: 1 },
          end: { line: 1, column: 2 },
        });
    }
  };
};

rule.ruleName = ruleName;
rule.messages = messages;
rule.meta = meta;

export default createPlugin(ruleName, rule);
