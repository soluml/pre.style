import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { defaultClientConditions, defaultServerConditions } from 'vite';
import { createVitest } from 'vitest/node';
import preStyle from '../src/index.ts';

const root = fileURLToPath(new URL('./fixtures/vitest', import.meta.url));

// Runs the fixture's tests with Vitest, as a project would: the plugin in
// Vite's config, and the matcher registered in a setup file.
test('the test helpers work in Vitest', async () => {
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
    const results = testModules.flatMap((module) =>
      [...module.children.allTests()].map((testCase) => {
        const { state, errors = [] } = testCase.result();
        return `${state} ${testCase.name}${errors.map((error) => `\n  ${error.message}`).join('')}`;
      }),
    );
    assert.deepEqual(results, [
      'passed reads the winning rule of a rendered element',
      'passed cn makes the later class win',
      'passed styleRule and stylesOf',
      'passed explains a value that lost',
    ]);
  } finally {
    await vitest.close();
  }
});
