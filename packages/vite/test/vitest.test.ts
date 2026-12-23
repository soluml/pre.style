import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultClientConditions, defaultServerConditions } from 'vite';
import { createVitest } from 'vitest/node';
import preStyle from '../src/index.ts';

const root = fileURLToPath(new URL('./fixtures/vitest', import.meta.url));

const PASSED = [
  'passed reads the winning rule of a rendered element',
  'passed cn makes the later class win',
  'passed styleRule and stylesOf',
  'passed explains a value that lost',
];

// Runs the fixture's tests with Vitest, as a project would: the plugin in
// Vite's config, and the matcher registered in a setup file. Returns each
// test's state and name, with its errors.
async function runVitest(cache: { fsModuleCache?: boolean; fsModuleCachePath?: string } = {}) {
  const client = ['pre.style-source', ...defaultClientConditions];
  const server = ['pre.style-source', ...defaultServerConditions];
  const vitest = await createVitest(
    {
      root,
      config: false,
      watch: false,
      reporters: [],
      environment: 'jsdom',
      setupFiles: ['./setup.ts'],
      include: ['*.spec.ts'],
      // pre.style's packages, from their TypeScript source.
      server: { deps: { inline: [/@pre\.style/, /packages\/(core|vite)\/src/] } },
      ...cache,
    },
    {
      plugins: [preStyle()],
      resolve: { conditions: client },
      ssr: { resolve: { conditions: server, externalConditions: ['pre.style-source', 'node'] } },
    },
  );
  try {
    const { testModules, unhandledErrors } = await vitest.start();
    assert.deepEqual(unhandledErrors, []);
    return testModules.flatMap((module) =>
      [...module.children.allTests()].map((testCase) => {
        const { state, errors = [] } = testCase.result();
        return `${state} ${testCase.name}${errors.map((error) => `\n  ${error.message}`).join('')}`;
      }),
    );
  } finally {
    await vitest.close();
  }
}

test('the test helpers work in Vitest', async () => {
  assert.deepEqual(await runVitest({ fsModuleCache: false }), PASSED);
});

// Vitest's module cache keeps transformed modules between runs, keyed by
// their source. A new block in another file changes the names dev gives
// `button.ts`'s classes without changing its source, so a cached
// `button.ts` would have last run's names.
test("Vitest's module cache doesn't keep last run's class names", async () => {
  const fsModuleCachePath = mkdtempSync(join(tmpdir(), 'pre-style-vitest-cache-'));
  // Sorted before `button.ts`, so its blocks are named first. Its properties
  // aren't `button.ts`'s, so the CSS order of `button.ts`'s rules is the same.
  const earlier = join(root, 'src', 'aaa.ts');
  try {
    assert.deepEqual(await runVitest({ fsModuleCache: true, fsModuleCachePath }), PASSED);
    writeFileSync(
      earlier,
      "import { css } from '@pre.style/core';\n\nexport const first = css`\n  display: block;\n  outline: none;\n`;\n",
    );
    assert.deepEqual(await runVitest({ fsModuleCache: true, fsModuleCachePath }), PASSED);
  } finally {
    rmSync(earlier, { force: true });
    rmSync(fsModuleCachePath, { recursive: true, force: true });
  }
});
