import stylelint, { type Rule } from 'stylelint';
import type { AtRule, Declaration, Node, Rule as CssRule } from 'postcss';
import { isStylesheet } from '../stylesheets.ts';
import { blockInfo } from '../syntax.ts';

const {
  createPlugin,
  utils: { report, ruleMessages, validateOptions },
} = stylelint;

export const ruleName = 'pre-style/no-important';

export const messages = ruleMessages(ruleName, {
  rejected: (property: string) =>
    `\`cn\` ignores \`!important\`: when a later class sets \`${property}\`, \`cn\` drops this declaration anyway. To make it win, pass its class to \`cn\` last.`,
});

const meta = {
  url: 'https://github.com/soluml/pre.style/tree/main/packages/stylelint#pre-styleno-important',
};

// A class in a selector, outside strings and attribute selectors.
const CLASS = /\.(?:-?[_a-zA-Z\u00a0-\uffff]|\\)/;
const hasClass = (selector: string) =>
  CLASS.test(selector.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\[[^\]]*\]/g, ''));

// Whether a declaration ends up in an atomic class: anywhere in a block,
// and in a stylesheet file, under a rule for a class. Rules without one
// (`:root`, `body`) are written as they are and never reach `cn`.
// Keyframes are never atomic.
function isAtomic(decl: Declaration, stylesheet: boolean): boolean {
  let classed = !stylesheet;
  for (
    let parent = decl.parent as Node | undefined;
    parent;
    parent = parent.parent as Node | undefined
  ) {
    if (parent.type === 'atrule' && /keyframes$/i.test((parent as AtRule).name)) return false;
    if (parent.type === 'rule' && hasClass((parent as CssRule).selector)) classed = true;
  }
  return classed;
}

// Reports `!important`, which `cn` doesn't respect: a later class that
// sets the same property replaces the declaration.
const rule: Rule<boolean> = (primary) => {
  return (root, result) => {
    const valid = validateOptions(result, ruleName, { actual: primary, possible: [true] });
    if (!valid) return;
    const file = root.source?.input.file;
    const lang = (root.raws as { preStyleLang?: string }).preStyleLang;
    const stylesheet = lang !== undefined && file !== undefined && isStylesheet(file);
    if (blockInfo(root) === undefined && !stylesheet) return;
    root.walkDecls((decl) => {
      if (!decl.important || !isAtomic(decl, stylesheet)) return;
      const text = decl.toString();
      const index = text.lastIndexOf('!');
      report({
        ruleName,
        result,
        node: decl,
        message: messages.rejected,
        messageArgs: [decl.prop],
        index,
        endIndex: text.length,
      });
    });
  };
};

rule.ruleName = ruleName;
rule.messages = messages;
rule.meta = meta;

export default createPlugin(ruleName, rule);
