import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';
import stylelint from 'stylelint';
import { languageOptions } from '../src/config.ts';
import { isStylesheet } from '../src/stylesheets.ts';

const project = fileURLToPath(new URL('stylesheets/', import.meta.url));
const path = (name: string) => join(project, name);
const syntax = fileURLToPath(new URL('../src/syntax.ts', import.meta.url));

describe('which files are pre.style stylesheets', () => {
  test('files named .pre.css or .pre.scss', () => {
    for (const name of [
      'src/button.pre.css',
      'src/card.pre.scss',
      'shared/base.pre.css',
      'src/chip.pre.css',
    ])
      assert.ok(isStylesheet(path(name)), name);
  });

  test('not other CSS, even where a file imports it', () => {
    assert.ok(!isStylesheet(path('src/global.css')));
    assert.ok(!isStylesheet(path('src/theme.module.css')));
  });
});

const lint = async (name: string, options = languageOptions) => {
  const { results } = await stylelint.lint({
    files: [path(name)],
    config: {
      customSyntax: syntax,
      languageOptions: options,
      rules: { 'declaration-property-value-no-unknown': true, 'property-no-unknown': true },
    },
  });
  return results[0].warnings.map(
    ({ line, column, rule }) => `${relative(project, path(name))}:${line}:${column} ${rule}`,
  );
};

describe('composes', () => {
  test('is an unknown property without its syntax', async () => {
    assert.deepEqual(await lint('src/button.pre.css', {} as typeof languageOptions), [
      'src/button.pre.css:2:3 property-no-unknown',
      'src/button.pre.css:7:3 property-no-unknown',
    ]);
  });

  test('is a known property, and its value is checked', async () => {
    assert.deepEqual(await lint('src/button.pre.css'), [
      'src/button.pre.css:7:13 declaration-property-value-no-unknown',
    ]);
  });

  test('in blocks', async () => {
    assert.deepEqual(await lint('src/button.tsx'), []);
  });
});
