import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { build, defaultClientConditions } from 'vite';
import type { ResolvedConfig, Rollup } from 'vite';
import preStyle from '../src/index.ts';
import type { PreStyleOptions } from '../src/index.ts';
import { convertTarget, resolveTargets } from '../src/targets.ts';

const v = (major: number, minor = 0) => (major << 16) | (minor << 8);
const VITE_DEFAULT = ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'];

// A resolved Vite config with only what `resolveTargets` reads.
const viteConfig = (cssTarget: unknown = VITE_DEFAULT, lightningTargets?: unknown) =>
  ({
    build: { cssTarget },
    css: {
      lightningcss: lightningTargets === undefined ? undefined : { targets: lightningTargets },
    },
  }) as unknown as ResolvedConfig;

// A package directory inside the repo, so the hoisted `browserslist` package
// resolves from it, with the given package.json fields.
function packageDir(fields: object = {}): string {
  const dir = mkdtempSync(fileURLToPath(new URL('./fixtures/.targets-', import.meta.url)));
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'targets', ...fields }));
  return dir;
}

const resolveIn = (fields: object, config: ResolvedConfig) => {
  const dir = packageDir(fields);
  const warned: string[] = [];
  try {
    return { targets: resolveTargets(config, dir, (message) => warned.push(message)), warned };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

describe('convertTarget', () => {
  test("converts esbuild targets as Vite's minifier does", () => {
    assert.deepEqual(convertTarget(['chrome111', 'safari16.4', 'ios16.4']), {
      chrome: v(111),
      safari: v(16, 4),
      ios_saf: v(16, 4),
    });
    // `esYYYY` means its browsers, and the lowest version of each wins.
    assert.deepEqual(convertTarget(['es2020', 'chrome70']), {
      chrome: v(70),
      edge: v(80),
      safari: v(14, 1),
      ios_saf: v(14, 5),
      firefox: v(80),
      opera: v(67),
    });
  });

  test('has no targets for esnext or browserless targets', () => {
    assert.equal(convertTarget('esnext'), undefined);
    assert.equal(convertTarget(['node20']), undefined);
    assert.equal(convertTarget(false), undefined);
  });

  test('rejects unknown targets', () => {
    assert.throws(() => convertTarget('netscape4'), /Unsupported target "netscape4"/);
  });
});

describe('resolveTargets', () => {
  test("uses Vite's default target without other settings", () => {
    assert.deepEqual(resolveIn({}, viteConfig()).targets, convertTarget(VITE_DEFAULT));
  });

  test("a browserslist config replaces Vite's default", () => {
    const { targets } = resolveIn({ browserslist: ['safari 15'] }, viteConfig());
    assert.deepEqual(targets, { safari: v(15) });
  });

  test("the project's own Vite targets beat browserslist", () => {
    const fields = { browserslist: ['safari 15'] };
    assert.deepEqual(resolveIn(fields, viteConfig(['firefox100'])).targets, {
      firefox: v(100),
    });
    assert.deepEqual(resolveIn(fields, viteConfig(VITE_DEFAULT, { chrome: v(90) })).targets, {
      chrome: v(90),
    });
  });

  test("Vite's own default `css.lightningcss.targets` doesn't count as the project's", () => {
    const { targets } = resolveIn(
      { browserslist: ['safari 15'] },
      viteConfig(VITE_DEFAULT, convertTarget(VITE_DEFAULT)),
    );
    assert.deepEqual(targets, { safari: v(15) });
  });

  test("warns about a browserslist config it can't read, and uses Vite's", () => {
    // Outside the repo, so `browserslist` doesn't resolve.
    const dir = mkdtempSync(join(tmpdir(), 'pre-style-targets-'));
    writeFileSync(join(dir, '.browserslistrc'), 'safari 15\n');
    const warned: string[] = [];
    try {
      const targets = resolveTargets(viteConfig(), dir, (message) => warned.push(message));
      assert.deepEqual(targets, convertTarget(VITE_DEFAULT));
      assert.deepEqual(warned, [
        "Found a browserslist config, but the `browserslist` package isn't installed, so the CSS uses Vite's targets. Install `browserslist` to use it.",
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('esnext means no targets', () => {
    assert.equal(resolveIn({}, viteConfig('esnext')).targets, undefined);
  });
});

describe('the plugin', () => {
  const fixture = fileURLToPath(new URL('./fixtures/targets', import.meta.url));

  const css = async (options: PreStyleOptions = {}, cssTarget?: string) => {
    const result = (await build({
      root: fixture,
      logLevel: 'silent',
      resolve: { conditions: ['pre.style-source', ...defaultClientConditions] },
      build: { write: false, minify: false, ...(cssTarget && { cssTarget }) },
      plugins: [preStyle(options)],
    })) as Rollup.RollupOutput;
    const file = result.output.find((item) => item.fileName === 'pre.style.css')!;
    return String((file as Rollup.OutputAsset).source);
  };

  test("writes the CSS for Vite's targets, with prefixes in the same class", async () => {
    const output = await css();
    assert.match(output, /\.\w+ \{\n {2}-webkit-user-select: none;\n {2}user-select: none;\n\}/);
  });

  test("the plugin's own targets win", async () => {
    const output = await css({ lightningcss: { targets: { chrome: v(120) } } });
    assert.doesNotMatch(output, /-webkit-user-select/);
  });

  test('esnext writes no prefixes', async () => {
    assert.doesNotMatch(await css({}, 'esnext'), /-webkit-user-select/);
  });
});
