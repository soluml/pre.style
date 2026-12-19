import { applyEdits, modify, parse, type ParseError } from 'jsonc-parser';

export const MAPPER_PACKAGE = '@pre.style/core';
// Its extensions, `.pre.css` and `.pre.scss`, come from the package's manifest.
export const MAPPER_ENTRY = { package: MAPPER_PACKAGE };

/** The declaration the README gives for TypeScript before 7.1. */
export const WILDCARD_DECLARATION = `declare module "*.pre.css" {
  const classes: { readonly [name: string]: string };
  export = classes;
}
declare module "*.pre.scss" {
  const classes: { readonly [name: string]: string };
  export = classes;
}
`;

/** Whether this TypeScript version has content mappers (7.1, prereleases included). */
export function supportsContentMappers(version: string): boolean {
  const [major = 0, minor = 0] = version.split('.').map((n) => parseInt(n, 10));
  return major > 7 || (major === 7 && minor >= 1);
}

/** Whether the project depends on pre.style, from its package.json text. */
export function usesPreStyle(packageJson: string): boolean {
  const pkg = parse(packageJson) ?? {};
  return ['dependencies', 'devDependencies'].some(
    (field) => pkg[field]?.['@pre.style/core'] || pkg[field]?.['@pre.style/vite'],
  );
}

function parseTsconfig(text: string) {
  const errors: ParseError[] = [];
  const config = parse(text, errors, { allowTrailingComma: true });
  if (errors.length || typeof config !== 'object' || config === null || Array.isArray(config)) {
    throw new Error('tsconfig.json is not a valid JSON object');
  }
  return config;
}

export function hasContentMapper(tsconfig: string): boolean {
  const mappers = parseTsconfig(tsconfig).contentMappers;
  return Array.isArray(mappers) && mappers.some((m) => m?.package === MAPPER_PACKAGE);
}

/** The tsconfig with pre.style's content mapper added, keeping its comments and formatting. */
export function addContentMapper(tsconfig: string): string {
  if (hasContentMapper(tsconfig)) return tsconfig;
  const indent = /^([ \t]+)"/m.exec(tsconfig)?.[1] ?? '  ';
  const exists = Array.isArray(parseTsconfig(tsconfig).contentMappers);
  const edits = modify(
    tsconfig,
    exists ? ['contentMappers', -1] : ['contentMappers'],
    exists ? MAPPER_ENTRY : [MAPPER_ENTRY],
    {
      formattingOptions: { insertSpaces: !indent.includes('\t'), tabSize: indent.length },
      isArrayInsertion: exists,
    },
  );
  return applyEdits(tsconfig, edits);
}

const WILDCARD = /declare\s+module\s+(["'])\*\.pre\.s?css\1\s*\{/;

/** Whether the text declares `"*.pre.css"` or `"*.pre.scss"` modules. */
export function hasWildcardDeclaration(text: string): boolean {
  return WILDCARD.test(text);
}
