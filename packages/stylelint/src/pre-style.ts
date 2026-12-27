import type { Config } from 'stylelint';
import type { LightningOptions } from '@pre.style/core/compiler';
import { plugins } from './plugins.ts';
import { ruleName } from './rules/compile.ts';
import { staticInterpolationSeverity } from './rules/no-static-interpolation.ts';
import { createSyntax } from './syntax.ts';
import { languageOptions, prependOverrides, type PrependOptions } from './config.ts';
import type { ScopeOptions } from './stylesheets.ts';

export interface PreStyleOptions extends PrependOptions, ScopeOptions {
  // Passed to Lightning CSS when blocks are compiled, as the bundler plugin's
  // `lightningcss` option (its `errorRecovery`, for example).
  lightningcss?: LightningOptions;
}

// pre.style's Stylelint config: the syntax that finds blocks, `composes`,
// prepended files as reference files, and pre.style's rules: `compile`, and
// warnings (errors for constant `${…}`) for pre.style's pitfalls. It sets
// no style rules, and leaves `pre-style/authoring-style` for projects to
// turn on. Put it last in `extends`, after configs (such as
// `stylelint-config-standard-scss`) that set their own `customSyntax`.
export function preStyle(options: PreStyleOptions = {}): Config {
  const { include, exclude, lightningcss, ...prepend } = options;
  return {
    plugins,
    customSyntax: createSyntax({ include, exclude }),
    languageOptions,
    rules: {
      [ruleName]: lightningcss === undefined ? true : [true, { lightningcss }],
      'pre-style/no-static-interpolation': [true, { severity: staticInterpolationSeverity }],
      'pre-style/no-important': [true, { severity: 'warning' }],
      'pre-style/no-marker-only-class': [true, { severity: 'warning' }],
    },
    overrides: prependOverrides(prepend),
  };
}
