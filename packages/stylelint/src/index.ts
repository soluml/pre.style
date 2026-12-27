import { plugins } from './plugins.ts';

// pre.style's Stylelint rules, for `plugins`.
export default plugins;
export { preStyle, type PreStyleOptions } from './pre-style.ts';
export { createSyntax } from './syntax.ts';
export { languageOptions, prependOverrides, type PrependOptions } from './config.ts';
export { staticInterpolationSeverity } from './rules/no-static-interpolation.ts';
export type { StaticKind } from './static-values.ts';
export type { ScopeOptions } from './stylesheets.ts';
export type { AuthoringStyle, AuthoringStyleOptions } from './rules/authoring-style.ts';
export type { CompileOptions } from './rules/compile.ts';
