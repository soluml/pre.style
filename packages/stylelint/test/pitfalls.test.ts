import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import stylelint from 'stylelint';
import { preStyle } from '../src/index.ts';

const project = fileURLToPath(new URL('compile/', import.meta.url));

// Lints code as a file in the test project, with the shareable config's
// rules, and returns `line:column severity rule` for pre.style's pitfall
// rules.
const lint = async (name: string, code: string) => {
  const { results } = await stylelint.lint({
    code,
    codeFilename: join(project, 'src', name),
    config: preStyle({ packages: [project] }),
  });
  return results.flatMap(({ warnings }) =>
    warnings
      .filter(({ rule }) => rule !== 'pre-style/compile')
      .map(({ line, column, severity, rule }) => `${line}:${column} ${severity} ${rule}`),
  );
};

const texts = async (name: string, code: string) => {
  const { results } = await stylelint.lint({
    code,
    codeFilename: join(project, 'src', name),
    config: preStyle({ packages: [project] }),
  });
  return results.flatMap(({ warnings }) => warnings.map(({ text }) => text));
};

const script = (body: string) => `import { css } from '@pre.style/core';\n${body}`;

describe('pre-style/no-static-interpolation', () => {
  test('literals are errors', async () => {
    assert.deepEqual(
      await lint(
        'a.tsx',
        script(
          "export const a = css`width: ${12}px; color: ${'red'}; top: ${-1}px; left: ${`1px`};`;",
        ),
      ),
      [
        '2:31 error pre-style/no-static-interpolation',
        '2:47 error pre-style/no-static-interpolation',
        '2:62 error pre-style/no-static-interpolation',
        '2:77 error pre-style/no-static-interpolation',
      ],
    );
  });

  test('names only ever declared as a literal `const` are errors, in any scope', async () => {
    assert.deepEqual(
      await lint(
        'a.tsx',
        script(`const size = 12 as const;
export const a = css\`width: \${size}px;\`;
export function B() {
  const gap = 4;
  return css\`gap: \${gap}px;\`;
}`),
      ),
      [
        '3:31 error pre-style/no-static-interpolation',
        '6:21 error pre-style/no-static-interpolation',
      ],
    );
  });

  test('imported values and member chains of them are warnings', async () => {
    assert.deepEqual(
      await lint(
        'a.tsx',
        script(`import { red } from './tokens';
import * as tokens from './tokens';
export const a = css\`color: \${red}; background: \${tokens.color['blue']};\`;`),
      ),
      [
        '4:31 warning pre-style/no-static-interpolation',
        '4:51 warning pre-style/no-static-interpolation',
      ],
    );
  });

  test('values that can change are not reported', async () => {
    assert.deepEqual(
      await lint(
        'a.tsx',
        script(`import { sizes } from './tokens';
const size = 12;
let mutable = 1;
export function A({ width, size: chosen }: { width: number; size: 'sm' }) {
  return css\`width: \${width}px; height: \${sizes[chosen]}px; top: \${mutable}px; left: \${f()}px;\`;
}
// \`size\` is also a parameter here, so it isn't always the constant.
export const B = (size: number) => css\`width: \${size}px;\`;
const f = () => 1;`),
      ),
      [],
    );
  });

  test('a shadowed import is not reported', async () => {
    assert.deepEqual(
      await lint(
        'a.tsx',
        script(`import { width } from './tokens';
export const A = ({ width }: { width: number }) => css\`width: \${width}px;\`;`),
      ),
      [],
    );
  });

  test('explains why', async () => {
    assert.deepEqual(await texts('a.ts', script('export const a = css`width: ${12}px;`;')), [
      "`${12}` never changes, but `${…}` adds pre.style's runtime to your bundle. Write the value in the block, or share it with Sass or a prepended file. (pre-style/no-static-interpolation)",
    ]);
  });
});

describe('pre-style/no-important', () => {
  test('`!important` in a block is a warning', async () => {
    assert.deepEqual(
      await lint(
        'a.ts',
        script('export const a = css`color: red !important; &:hover { top: 0 ! important; }`;'),
      ),
      ['2:33 warning pre-style/no-important', '2:62 warning pre-style/no-important'],
    );
    assert.deepEqual(await texts('a.ts', script('export const a = css`color: red !important;`;')), [
      '`cn` ignores `!important`: when a later class sets `color`, `cn` drops this declaration anyway. To make it win, pass its class to `cn` last. (pre-style/no-important)',
    ]);
  });

  test('in a stylesheet file, only under a class', async () => {
    assert.deepEqual(
      await lint(
        'x.pre.css',
        `:root { --a: 1 !important; }
.card { color: red !important; }
@keyframes k { from { top: 0 !important; } }
`,
      ),
      ['2:20 warning pre-style/no-important'],
    );
  });

  test('plain CSS files are not reported', async () => {
    assert.deepEqual(await lint('global.css', `.card { color: red !important; }`), []);
  });
});

describe('pre-style/no-marker-only-class', () => {
  test('a class only in a compound is a warning, at its first appearance', async () => {
    assert.deepEqual(
      await lint(
        'x.pre.css',
        `.tab { color: red; }
.tab.active { color: blue; }
.tab { &.open { color: green; } }
`,
      ),
      ['2:5 warning pre-style/no-marker-only-class', '3:9 warning pre-style/no-marker-only-class'],
    );
    assert.deepEqual(await texts('x.pre.css', `.tab.active { color: blue; }`), [
      "`.active` has no styles of its own. It's only in compound selectors, so its export applies nothing unless the element also has the other class. Use it together with that class, or give it styles of its own. (pre-style/no-marker-only-class)",
    ]);
  });

  test('classes with styles or `composes` of their own are not reported', async () => {
    assert.deepEqual(
      await lint(
        'x.pre.css',
        `.base { color: gray; }
.tab.active { color: blue; }
.active { composes: base; }
.tab.open { color: red; }
.open { font-weight: bold; }
.card:hover .title { color: red; }
`,
      ),
      [],
    );
  });

  test('plain CSS files are not reported', async () => {
    assert.deepEqual(await lint('global.css', `.tab.active { color: blue; }`), []);
  });
});
