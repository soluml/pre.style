import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import {
  build,
  createServer,
  createServerModuleRunner,
  defaultServerConditions,
  type ViteDevServer,
} from 'vite';
import type { ModuleRunner } from 'vite/module-runner';
import preStyle from '../src/index.ts';
import { createStyleTesting, type RuleData } from '../src/testing.ts';

const root = fileURLToPath(new URL('./fixtures/testing', import.meta.url));

// The matcher with a context like Vitest's, without Vitest.
const expectStyle = (
  matchers: ReturnType<typeof createStyleTesting>['matchers'],
  isNot = false,
) => ({
  run: (...args: Parameters<typeof matchers.toHaveStyleRule>) =>
    matchers.toHaveStyleRule.call(
      {
        isNot,
        equals: (a: unknown, b: unknown) =>
          (b as { asymmetricMatch(x: unknown): boolean }).asymmetricMatch(a),
      },
      ...args,
    ),
});

const rule = (data: Partial<RuleData> & Pick<RuleData, 'className' | 'property'>): RuleData => ({
  selector: '&',
  atRules: [],
  values: ['x'],
  important: false,
  covers: [],
  specificity: [0, 1, 0],
  order: 0,
  ...data,
});

describe('createStyleTesting', () => {
  const { styleRule, stylesOf, matchers } = createStyleTesting([
    rule({ className: 'A', property: 'color', values: ['red'], order: 1 }),
    rule({ className: 'B', property: 'color', values: ['gray'], order: 2 }),
    rule({
      className: 'C',
      property: 'color',
      values: ['black'],
      selector: '&:hover',
      specificity: [0, 2, 0],
      order: 3,
    }),
    rule({
      className: 'D',
      property: 'color',
      values: ['blue'],
      atRules: ['@media (width >= 768px)'],
      order: 4,
    }),
    rule({ className: 'E', property: 'color', values: ['purple'], important: true, order: 0 }),
    rule({
      className: 'F',
      property: 'padding',
      values: ['var(--gap)'],
      covers: ['padding-top', 'padding-bottom'],
      order: 5,
    }),
    rule({ className: 'G', property: 'padding-top', values: ['1rem'], order: 6 }),
    rule({ className: 'H', property: 'background-color', values: ['#fff'], order: 7 }),
  ]);

  test('the later rule in the CSS wins, whatever the class string order', () => {
    assert.equal(styleRule('B A', 'color')?.value, 'gray');
    assert.equal(styleRule('A B', 'color')?.value, 'gray');
  });

  test('!important beats order', () => {
    assert.equal(styleRule('A B E', 'color')?.value, 'purple');
  });

  test('rules under conditions only count when asked for', () => {
    assert.equal(styleRule('B C D', 'color')?.value, 'gray');
    assert.equal(styleRule('B C D', 'color', { modifier: ':hover' })?.value, 'black');
    assert.equal(styleRule('B C D', 'color', { modifier: '&:hover' })?.value, 'black');
    // `min-width` is the range syntax the compiler prints.
    assert.equal(styleRule('B C D', 'color', { media: '(min-width: 768px)' })?.value, 'blue');
  });

  test('a shorthand covers its longhands, and the later rule wins', () => {
    assert.equal(styleRule('F G', 'padding-top')?.value, '1rem');
    assert.deepEqual(styleRule('F', 'padding-top'), {
      property: 'padding',
      value: 'var(--gap)',
      fallbacks: [],
      important: false,
      className: 'F',
      selector: '&',
      atRules: [],
    });
  });

  test('stylesOf lists each property with its winner and the rules it overrides', () => {
    const styles = stylesOf('A B C');
    assert.deepEqual(Object.keys(styles), ['color']);
    assert.equal(styles.color.value, 'gray');
    assert.deepEqual(
      styles.color.overridden.map(({ className }) => className),
      ['A'],
    );
  });

  test('reads elements, and ignores classes that are not pre.style', () => {
    const element = { getAttribute: (name: string) => (name === 'class' ? 'other A' : null) };
    assert.equal(styleRule(element, 'color')?.value, 'red');
    assert.throws(() => styleRule(42 as never, 'color'), /expected an element or a class string/);
  });

  test('toHaveStyleRule compares the winning value, written any way CSS allows', () => {
    const { run } = expectStyle(matchers);
    assert.equal(run('H', 'background-color', 'white').pass, true);
    assert.equal(run('H', 'background-color', /fff/).pass, true);
    assert.equal(run('H', 'background-color').pass, true);
    assert.equal(run('H', 'color').pass, false);
    assert.equal(run('B', 'color', 'black', { modifier: ':hover' }).pass, false);
    assert.equal(run('B C', 'color', 'black', { modifier: ':hover' }).pass, true);
  });

  test('toHaveStyleRule explains a value that lost, and suggests cn', () => {
    const { pass, message } = expectStyle(matchers).run('A B', 'color', 'red');
    assert.equal(pass, false);
    assert.equal(
      message(),
      'Expected color to be "red", but it\'s "gray", from .B (color: gray). .A (color: red) is on the element too, but loses to it, which comes later in the CSS. To have the later class in the class string win, combine them with `cn`.',
    );
  });

  test('toHaveStyleRule explains a missing property, with longhands', () => {
    assert.equal(
      expectStyle(matchers).run('G', 'padding').message(),
      "Expected a pre.style rule to set padding, but none of the element's classes do. pre.style expands shorthands into longhands, so check one of them, such as padding-top.",
    );
  });

  test('negated', () => {
    const { pass, message } = expectStyle(matchers, true).run('A', 'color', 'red');
    assert.equal(pass, true);
    assert.equal(message(), 'Expected color not to be "red", but .A (color: red) sets it.');
  });
});

describe('virtual:pre.style/test', () => {
  let server: ViteDevServer;
  let runner: ModuleRunner;
  const conditions = ['pre.style-source', ...defaultServerConditions];

  before(async () => {
    server = await createServer({
      root,
      logLevel: 'silent',
      mode: 'test',
      server: { middlewareMode: true, ws: false },
      resolve: { conditions },
      environments: {
        ssr: { resolve: { conditions, externalConditions: ['pre.style-source', 'node'] } },
      },
      // A browser without `svh`, so `tall` keeps its fallback.
      plugins: [preStyle({ lightningcss: { targets: { safari: 14 << 16 } } })],
    });
    runner = createServerModuleRunner(server.environments.ssr);
  });

  after(async () => {
    await runner.close();
    await server.close();
  });

  test("has every class in the project, even ones loaded after it, and reads them like the browser's cascade", async () => {
    // Loaded before the components, as a test's setup file would be.
    const testing = await runner.import('virtual:pre.style/test');
    const button = await runner.import('/src/button.ts');
    const { grid } = await runner.import('/src/unimported.ts');

    // `base` comes later in the CSS than `danger`, so its color wins even
    // though `danger` is later in the class string.
    assert.equal(testing.styleRule(`${button.base} ${button.danger}`, 'color').value, 'gray');
    // Values are as the CSS file has them, and the matcher compares them
    // however they're written.
    assert.equal(testing.styleRule(button.base, 'color', { modifier: ':hover' }).value, '#000');
    assert.equal(
      testing.styleRule(button.base, 'color', { media: '(min-width: 768px)' }).value,
      '#00f',
    );
    const { run } = expectStyle(testing.matchers);
    assert.equal(run(button.base, 'color', 'black', { modifier: ':hover' }).pass, true);
    assert.equal(run(button.base, 'color', 'blue', { media: '(min-width: 768px)' }).pass, true);
    assert.equal(run(`${button.base} ${button.danger}`, 'color', 'red').pass, false);
    assert.equal(testing.styleRule(`${button.base} ${button.loud}`, 'color').value, 'purple');
    assert.deepEqual(testing.styleRule(button.tall, 'height'), {
      property: 'height',
      value: '100svh',
      fallbacks: ['100%'],
      important: false,
      className: testing.styleRule(button.tall, 'height').className,
      selector: '&',
      atRules: [],
    });
    assert.equal(testing.styleRule(button.cardClass, 'margin-top').value, '0');
    assert.equal(testing.styleRule(grid, 'display').value, 'grid');
  });

  test('is only for tests, not builds', async () => {
    await assert.rejects(
      build({
        root,
        logLevel: 'silent',
        resolve: { conditions: ['pre.style-source'] },
        build: {
          write: false,
          rollupOptions: { input: 'virtual:pre.style/test' },
        },
        plugins: [preStyle()],
      }),
      /virtual:pre\.style\/test is for tests/,
    );
  });
});
