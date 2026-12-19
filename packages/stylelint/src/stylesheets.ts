import { statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import picomatch from 'picomatch';
import { isSheetFile } from '@pre.style/core/find';
import { readConfig } from '@pre.style/core/compiler';

// Files with blocks, when the field has no `include`: the Vite plugin's
// default.
const DEFAULT_INCLUDE = ['**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts,html,astro}'];
const NODE_MODULES = '**/node_modules/**';

const stamp = (file: string) => {
  try {
    const { mtimeMs, size } = statSync(file);
    return `${mtimeMs}:${size}`;
  } catch {
    return null;
  }
};

// Which files a package's blocks are linted in, overriding the field's
// `include` and `exclude`. Globs are relative to each package.
export interface ScopeOptions {
  include?: string | string[];
  exclude?: string | string[];
}

const list = (value: string | string[] | undefined) =>
  value === undefined ? undefined : [value].flat();

// A package's files that its blocks are linted in, as the build compiles
// them.
class PackageScope {
  readonly #dir: string;
  readonly manifest: string | null;
  readonly #matches: (path: string) => boolean;

  constructor(dir: string, include: string[], exclude: string[], manifest: string | null) {
    this.#dir = dir;
    this.manifest = manifest;
    this.#matches = picomatch(include, { ignore: exclude, dot: true });
  }

  // Whether a file is in the package's `include` and not its `exclude`, by
  // its path, so a file that isn't saved yet (in an editor) is matched too.
  includes(file: string): boolean {
    const path = relative(this.#dir, file);
    return !path.startsWith('..') && !isAbsolute(path) && this.#matches(path.replaceAll('\\', '/'));
  }
}

const scopes = new Map<string, PackageScope>();

// The scope of the package a file belongs to: the nearest package.json, and
// its `pre.style` field's `include` and `exclude` (or `scope`'s). Rebuilt
// when the package.json changes. Null outside any package.
function scopeFor(file: string, scope: ScopeOptions = {}): PackageScope | null {
  const { dir, config } = readConfig(dirname(file));
  const manifest = join(dir, 'package.json');
  const current = stamp(manifest);
  if (current === null) return null;
  const key = `${dir}\n${JSON.stringify(scope)}`;
  let index = scopes.get(key);
  if (index === undefined || index.manifest !== current) {
    index = new PackageScope(
      dir,
      list(scope.include) ?? list(config.include) ?? DEFAULT_INCLUDE,
      [...(list(scope.exclude) ?? list(config.exclude) ?? []), NODE_MODULES],
      current,
    );
    scopes.set(key, index);
  }
  return index;
}

// Whether a source file's blocks are linted: it's in its package's `include`
// and not its `exclude`, so lint scope matches build scope. A file outside
// any package is linted.
export function inScope(file: string, scope?: ScopeOptions): boolean {
  const index = scopeFor(resolve(file), scope);
  return index === null || index.includes(resolve(file));
}

// Whether a `.css` or `.scss` file is a pre.style stylesheet: its name ends
// in `.pre.css` or `.pre.scss`. Other CSS is ordinary global CSS.
export const isStylesheet = (file: string): boolean => isSheetFile(file);

// Forgets every package's scope, for tests.
export function clearPackageScopees(): void {
  scopes.clear();
}
