import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { browserslistToTargets, type Targets } from 'lightningcss';
import type { ResolvedConfig } from 'vite';

// Vite's default `build.target` (`'baseline-widely-available'`), as Vite
// resolves it. Copied, as Vite doesn't export it; if Vite changes its
// default, a project on the new default counts as having set its own target,
// which only means a browserslist config doesn't replace it.
const VITE_DEFAULT_TARGET = ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'];

// Lightning CSS's browser names for esbuild's, and the browsers each `esYYYY`
// target means: Vite's `convertTargets` (MIT), which Vite doesn't export.
// `false` names a target without a browser, which is skipped.
const BROWSERS: Record<string, keyof Targets | false> = {
  chrome: 'chrome',
  edge: 'edge',
  firefox: 'firefox',
  hermes: false,
  ie: 'ie',
  ios: 'ios_saf',
  node: false,
  opera: 'opera',
  rhino: false,
  safari: 'safari',
};
const ES: Record<number, string[]> = {
  2015: ['chrome49', 'edge13', 'safari10', 'ios10', 'firefox44', 'opera36'],
  2016: ['chrome50', 'edge13', 'safari10', 'ios10', 'firefox43', 'opera37'],
  2017: ['chrome58', 'edge15', 'safari11', 'ios11', 'firefox52', 'opera45'],
  2018: ['chrome63', 'edge79', 'safari12', 'ios12', 'firefox58', 'opera50'],
  2019: ['chrome73', 'edge79', 'safari12.1', 'ios12.1', 'firefox64', 'opera60'],
  2020: ['chrome80', 'edge80', 'safari14.1', 'ios14.5', 'firefox80', 'opera67'],
  2021: ['chrome85', 'edge85', 'safari14.1', 'ios14.5', 'firefox80', 'opera71'],
  2022: ['chrome94', 'edge94', 'safari16.4', 'ios16.4', 'firefox93', 'opera80'],
  2023: ['chrome110', 'edge110', 'safari16.4', 'ios16.4', 'firefox146', 'opera96'],
  2024: ['chrome119', 'edge119', 'safari17.4', 'ios17.4', 'firefox145', 'opera105'],
  2025: ['chrome136', 'edge136', 'safari26.0', 'ios26.0', 'firefox138', 'opera121'],
};

// Converts an esbuild target (`'safari16.4'`, `['chrome111', 'es2020']`) to
// Lightning CSS targets, as Vite's CSS minifier does. Undefined for
// `'esnext'` or targets without browsers.
export function convertTarget(target: string | string[] | false | undefined): Targets | undefined {
  if (!target) return undefined;
  const targets: Targets = {};
  const entries = [target].flat().flatMap((entry) => {
    const es = /es(6|\d{4})/.exec(entry);
    if (es === null) return [entry];
    const year = es[1] === '6' ? 2015 : Number(es[1]);
    const browsers = ES[year];
    if (browsers === undefined) throw new Error(`Unsupported target "${entry}"`);
    return browsers;
  });
  for (const entry of entries) {
    if (entry === 'esnext') continue;
    const index = entry.search(/\d/);
    const browser = index >= 0 ? BROWSERS[entry.slice(0, index)] : undefined;
    if (browser === false) continue;
    if (browser === undefined) throw new Error(`Unsupported target "${entry}"`);
    const [major, minor = 0] = entry
      .slice(index)
      .split('.')
      .map((part) => parseInt(part, 10));
    if (Number.isNaN(major) || Number.isNaN(minor))
      throw new Error(`Unsupported target "${entry}"`);
    const version = (major << 16) | (minor << 8);
    if (targets[browser] === undefined || version < targets[browser]!) targets[browser] = version;
  }
  return Object.keys(targets).length > 0 ? targets : undefined;
}

const sameTargets = (a: string | string[] | false | undefined, b: string[]) =>
  Array.isArray(a) && a.length === b.length && a.every((entry, i) => entry === b[i]);

// The browsers in the project's browserslist config (a `browserslist` field
// in package.json, `.browserslistrc`, or `browserslist`), resolved with the
// project's own `browserslist` package. Undefined without a config. A config
// that can't be read because `browserslist` isn't installed is reported.
function browserslistTargets(dir: string, warn: (message: string) => void): Targets | undefined {
  const require = createRequire(join(dir, 'package.json'));
  let browserslist: {
    (queries?: string | readonly string[], options?: { path?: string }): string[];
    loadConfig(options: { path: string }): string[] | undefined;
  };
  try {
    browserslist = require('browserslist');
  } catch {
    if (hasBrowserslistConfig(dir))
      warn(
        "Found a browserslist config, but the `browserslist` package isn't installed, so the CSS uses Vite's targets. Install `browserslist` to use it.",
      );
    return undefined;
  }
  const queries = browserslist.loadConfig({ path: dir });
  if (queries === undefined) return undefined;
  return browserslistToTargets(browserslist(queries, { path: dir }));
}

function hasBrowserslistConfig(dir: string): boolean {
  if (existsSync(join(dir, '.browserslistrc')) || existsSync(join(dir, 'browserslist')))
    return true;
  try {
    const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    return manifest.browserslist !== undefined;
  } catch {
    return false;
  }
}

// The browsers the CSS is written for, when the plugin's `lightningcss`
// option has no `targets`, so pre.style prefixes and keeps fallbacks as the
// rest of the app's CSS does. In order: Vite's `css.lightningcss.targets`
// or `build.cssTarget` (which defaults to `build.target`) when the project
// sets one, its browserslist config, and Vite's default target. Vite itself
// ignores browserslist; a config is used over Vite's default because a
// project with one has said which browsers it supports.
export function resolveTargets(
  config: ResolvedConfig,
  dir: string,
  warn: (message: string) => void,
): Targets | undefined {
  const lightning = config.css.lightningcss?.targets;
  const viteDefault = convertTarget(VITE_DEFAULT_TARGET);
  if (lightning !== undefined && JSON.stringify(lightning) !== JSON.stringify(viteDefault))
    return lightning;
  const { cssTarget } = config.build;
  if (cssTarget && !sameTargets(cssTarget, VITE_DEFAULT_TARGET)) return convertTarget(cssTarget);
  return browserslistTargets(dir, warn) ?? convertTarget(cssTarget || VITE_DEFAULT_TARGET);
}
