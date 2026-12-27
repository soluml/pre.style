import { dirname, resolve } from 'node:path';
import { readConfig } from '@pre.style/core/compiler';
import stylelint, { type Rule } from 'stylelint';
import { prependedFiles } from '../config.ts';
import { isStylesheet } from '../stylesheets.ts';
import { blockInfo } from '../syntax.ts';

const {
  createPlugin,
  utils: { report, ruleMessages, validateOptions },
} = stylelint;

export const ruleName = 'pre-style/authoring-style';

export const messages = ruleMessages(ruleName, {
  rejectedFile: () =>
    'This project writes its styles in blocks. Move these to `css` or `scss` blocks in the files that use them.',
  rejectedBlock: () =>
    'This project writes its styles in stylesheet files. Move this block to a `.pre.css` or `.pre.scss` file and import its class.',
});

const meta = {
  url: 'https://github.com/soluml/pre.style/tree/main/packages/stylelint#pre-styleauthoring-style',
};

// Where a project writes its styles: `css` and `scss` blocks, or
// `.pre.css` and `.pre.scss` files.
export type AuthoringStyle = 'blocks' | 'files';

export interface AuthoringStyleOptions {
  // With `'files'`, allows blocks with `${…}`, which stylesheet files can't
  // have.
  ignore?: 'interpolated-blocks' | 'interpolated-blocks'[];
}

// Whether a file is one its package prepends, which isn't compiled as a
// stylesheet of its own, whatever its name.
function isPrepended(file: string): boolean {
  const { dir, config } = readConfig(dirname(file));
  return prependedFiles(dir, config.prependFiles).includes(resolve(file));
}

// Reports styles written the way the project doesn't: stylesheet files with
// `'blocks'`, and blocks with `'files'`. Off unless a project chooses one.
const rule: Rule<AuthoringStyle, AuthoringStyleOptions> = (primary, secondary) => {
  return (root, result) => {
    const valid = validateOptions(
      result,
      ruleName,
      { actual: primary, possible: ['blocks', 'files'] },
      { actual: secondary, possible: { ignore: ['interpolated-blocks'] }, optional: true },
    );
    if (!valid) return;

    if (primary === 'blocks') {
      const file = root.source?.input.file;
      const lang = (root.raws as { preStyleLang?: string }).preStyleLang;
      if (file === undefined || lang === undefined || !isStylesheet(file) || isPrepended(file))
        return;
      report({
        ruleName,
        result,
        node: root,
        message: messages.rejectedFile,
        start: { line: 1, column: 1 },
        end: { line: 1, column: 2 },
      });
      return;
    }

    const block = blockInfo(root);
    if (block === undefined) return;
    const ignored = [secondary?.ignore ?? []].flat();
    if (block.expressions.length > 0 && ignored.includes('interpolated-blocks')) return;
    const { line, column } = block.found;
    report({
      ruleName,
      result,
      node: root,
      message: messages.rejectedBlock,
      start: { line, column },
      end: { line, column: column + 1 },
    });
  };
};

rule.ruleName = ruleName;
rule.messages = messages;
rule.meta = meta;

export default createPlugin(ruleName, rule);
