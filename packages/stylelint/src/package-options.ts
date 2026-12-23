import { statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { findLibraries, readConfig, type CompilerOptions } from '@pre.style/core/compiler';

// How long a package's compiler options are trusted, as for the
// stylesheet index.
const REVALIDATE_MS = 1000;

interface PackageOptions {
  options: CompilerOptions;
  stamp: string | null;
  checked: number;
}

const packages = new Map<string, PackageOptions>();

const stamp = (file: string) => {
  try {
    const { mtimeMs, size } = statSync(file);
    return `${mtimeMs}:${size}`;
  } catch {
    return null;
  }
};

// The compiler options for a file's package: the nearest package.json's
// field, read again when it changes. Each package compiles its own files
// with its own prepended files, and its libraries with theirs.
export function packageOptions(file: string): CompilerOptions {
  const { dir } = readConfig(dirname(file));
  const manifest = join(dir, 'package.json');
  const now = Date.now();
  const cached = packages.get(dir);
  if (cached !== undefined && now - cached.checked < REVALIDATE_MS) return cached.options;
  const current = stamp(manifest);
  if (cached !== undefined && cached.stamp === current) {
    cached.checked = now;
    return cached.options;
  }
  const { config } = readConfig(dir);
  const options: CompilerOptions = {
    root: dir,
    prependFiles: config.prependFiles,
    keyframeLocalization: config.keyframeLocalization,
    customPropertyLocalization: config.customPropertyLocalization,
    libraries: findLibraries(dir, config.libraries).map((library) => ({
      dir: library.dir,
      prependFiles: library.prependFiles,
      keyframeLocalization: library.keyframeLocalization,
      customPropertyLocalization: library.customPropertyLocalization,
    })),
    // Sass warnings aren't lint problems.
    warn: () => {},
  };
  packages.set(dir, { options, stamp: current, checked: now });
  return options;
}

// For tests: forgets every package's options.
export function clearPackageOptions(): void {
  packages.clear();
}
