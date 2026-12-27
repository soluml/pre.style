import authoringStyle from './rules/authoring-style.ts';
import compile from './rules/compile.ts';
import noImportant from './rules/no-important.ts';
import noMarkerOnlyClass from './rules/no-marker-only-class.ts';
import noStaticInterpolation from './rules/no-static-interpolation.ts';

// pre.style's Stylelint rules, for `plugins`.
export const plugins = [
  compile,
  noStaticInterpolation,
  noImportant,
  noMarkerOnlyClass,
  authoringStyle,
];
