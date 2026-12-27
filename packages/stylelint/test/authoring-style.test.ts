import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import stylelint, { type ConfigRuleSettings } from 'stylelint';
import { preStyle } from '../src/index.ts';

const ruleName = 'pre-style/authoring-style';
const project = fileURLToPath(new URL('compile/', import.meta.url));

type Setting = ConfigRuleSettings<unknown, object>;

const run = async (setting: Setting | undefined, name: string, code: string, dir = project) => {
  const config = preStyle({ packages: [dir] });
  const { results } = await stylelint.lint({
    code,
    codeFilename: join(dir, 'src', name),
    config: {
      ...config,
      rules: setting === undefined ? config.rules : { ...config.rules, [ruleName]: setting },
    },
  });
  return results[0];
};

// The rule's warnings, as `line:column severity`.
const lint = async (...args: Parameters<typeof run>) =>
  (await run(...args)).warnings
    .filter(({ rule }) => rule === ruleName)
    .map(({ line, column, severity }) => `${line}:${column} ${severity}`);

const script = (body: string) => `import { css, scss } from '@pre.style/core';\n${body}`;
const block = script('export const a = css`color: red;`;');
const mixed = script(
  'export const a = css`color: red;`;\nexport const b = (w: number) => css`width: ${w}px;`;',
);
const sheet = '.card { color: red; }\n';

describe('pre-style/authoring-style', () => {
  test('is off by default, and with `null`', async () => {
    for (const setting of [undefined, null]) {
      assert.deepEqual(await lint(setting, 'a.ts', block), []);
      assert.deepEqual(await lint(setting, 'x.pre.css', sheet), []);
    }
  });

  test("'blocks' reports each stylesheet file once, and no blocks", async () => {
    assert.deepEqual(await lint('blocks', 'x.pre.css', `${sheet}.b { top: 0; }\n`), ['1:1 error']);
    assert.deepEqual(await lint('blocks', 'x.pre.scss', sheet), ['1:1 error']);
    assert.deepEqual(await lint('blocks', 'a.ts', mixed), []);
  });

  test("'files' reports each block, and no stylesheet files", async () => {
    assert.deepEqual(
      await lint(
        'files',
        'a.ts',
        script('export const a = css`color: red;`;\nexport const b = scss`top: 0;`;'),
      ),
      ['2:22 error', '3:23 error'],
    );
    assert.deepEqual(
      await lint(
        'files',
        'a.astro',
        "---\nimport { css } from '@pre.style/core';\n---\n<p class={css`color: red;`}></p>\n",
      ),
      ['4:15 error'],
    );
    assert.deepEqual(await lint('files', 'a.html', '<p class="css`color: red;`"></p>\n'), [
      '1:15 error',
    ]);
    assert.deepEqual(await lint('files', 'x.pre.css', sheet), []);
  });

  test("'files' can allow blocks with `${…}`", async () => {
    assert.deepEqual(await lint('files', 'a.ts', mixed), ['2:22 error', '3:37 error']);
    for (const ignore of ['interpolated-blocks', ['interpolated-blocks']])
      assert.deepEqual(await lint(['files', { ignore }], 'a.ts', mixed), ['2:22 error']);
  });

  test('CSS that pre.style does not compile is not reported', async () => {
    for (const setting of ['blocks', 'files']) {
      assert.deepEqual(await lint(setting, 'global.css', sheet), []);
      assert.deepEqual(await lint(setting, 'x.module.css', sheet), []);
      assert.deepEqual(await lint(setting, 'a.html', '<style>p { color: red; }</style>\n'), []);
      assert.deepEqual(
        await lint(setting, 'a.ts', "import { css } from 'other';\nexport const a = css`top: 0;`;"),
        [],
      );
    }
  });

  test('prepended files are not reported, whatever their name', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pre-style-'));
    try {
      writeFileSync(
        join(dir, 'package.json'),
        JSON.stringify({ name: 'x', 'pre.style': { prependFiles: ['src/tokens.pre.css'] } }),
      );
      mkdirSync(join(dir, 'src'));
      writeFileSync(join(dir, 'src', 'tokens.pre.css'), sheet);
      assert.deepEqual(await lint('blocks', 'tokens.pre.css', sheet, dir), []);
      assert.deepEqual(await lint('blocks', 'x.pre.css', sheet, dir), ['1:1 error']);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  test('can be disabled with a comment', async () => {
    assert.deepEqual(
      await lint('blocks', 'x.pre.css', `/* stylelint-disable ${ruleName} */\n${sheet}`),
      [],
    );
    assert.deepEqual(
      await lint(
        'files',
        'a.ts',
        script(
          `export const a = css\`/* stylelint-disable-line ${ruleName} */\n  color: red;\n\`;`,
        ),
      ),
      [],
    );
  });

  test('takes a severity, and rejects other options', async () => {
    assert.deepEqual(await lint(['files', { severity: 'warning' }], 'a.ts', block), [
      '2:22 warning',
    ]);
    for (const setting of ['both', false, ['files', { ignore: ['nope'] }]] as Setting[])
      assert.equal((await run(setting, 'a.ts', block)).invalidOptionWarnings.length, 1);
  });

  test('explains what to do', async () => {
    const text = async (setting: string, name: string, code: string) =>
      (await run(setting, name, code)).warnings.map((warning) => warning.text);
    assert.deepEqual(await text('blocks', 'x.pre.css', sheet), [
      'This project writes its styles in blocks. Move these to `css` or `scss` blocks in the files that use them. (pre-style/authoring-style)',
    ]);
    assert.deepEqual(await text('files', 'a.ts', block), [
      'This project writes its styles in stylesheet files. Move this block to a `.pre.css` or `.pre.scss` file and import its class. (pre-style/authoring-style)',
    ]);
  });
});
