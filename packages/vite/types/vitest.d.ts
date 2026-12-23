import type { StyleOptions } from '@pre.style/vite/testing';

interface PreStyleMatchers<R> {
  // Whether the rule that wins for `property` on the element (or class
  // string) has `value`: a string, a RegExp, or an asymmetric matcher.
  // Without a value, whether any of its classes set the property.
  toHaveStyleRule(property: string, value?: unknown, options?: StyleOptions): R;
}

// Vitest 4's matcher interface, whose type parameters a merged declaration
// has to repeat exactly.
declare module 'vitest' {
  interface Matchers<
    R extends void | Promise<void> = void | Promise<void>,
    T = unknown,
  > extends PreStyleMatchers<R> {}
}
