// Types for `virtual:pre.style/test`, and for the `toHaveStyleRule` matcher
// it gives Vitest. Add `"@pre.style/vite/test"` to `compilerOptions.types`
// in tsconfig.json, or reference it:
//
//   /// <reference types="@pre.style/vite/test" />

// This file declares a module by name, so it can't import: an import would
// make it a module itself, where `declare module` only augments one.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./vitest.d.ts" />

declare module 'virtual:pre.style/test' {
  import type { StyleOptions, StyleRule, StyleRules, StyleTarget } from '@pre.style/vite/testing';

  export type { StyleOptions, StyleRule, StyleRules, StyleTarget };

  // The rule that sets `property` on the element (or class string), as the
  // browser's cascade picks it, or undefined if none of its classes do.
  export function styleRule(
    target: StyleTarget,
    property: string,
    options?: StyleOptions,
  ): StyleRule | undefined;

  // Every property the element's classes set, with the rule that wins and
  // the ones it overrides.
  export function stylesOf(target: StyleTarget, options?: StyleOptions): StyleRules;

  // For `expect.extend(matchers)`.
  export const matchers: {
    toHaveStyleRule(
      received: StyleTarget,
      property: string,
      value?: unknown,
      options?: StyleOptions,
    ): { pass: boolean; message: () => string; actual: unknown; expected: unknown };
  };
}
