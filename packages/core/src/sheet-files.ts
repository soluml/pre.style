// Stylesheet files are named by their suffix: `button.pre.css` is compiled
// like a `css` block and `button.pre.scss` like an `scss` block. Other `.css`
// and `.scss` files, including `.module.css`, are left to the bundler.
//
// The suffix is also what lets TypeScript's content mapper type them in Vite
// and Astro apps: for an import without attributes, TypeScript prefers the
// mapped file over wildcard declarations such as `vite/client`'s
// `declare module '*.css' {}`.
export const SHEET_EXTENSIONS = ['.pre.css', '.pre.scss'] as const;

// Whether a path or specifier names a stylesheet file. One with a query
// (`./button.pre.css?inline`) doesn't.
export const isSheetFile = (path: string): boolean =>
  SHEET_EXTENSIONS.some((extension) => path.endsWith(extension));
