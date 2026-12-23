import { transform } from 'lightningcss';

// Helpers for unit tests, which `virtual:pre.style/test` binds to the
// project's rules. They read a class string's rules the way a browser's
// cascade would, without a stylesheet: test DOMs such as jsdom don't apply
// the CSS file.

// One atomic class's rule, as the plugin describes it.
export interface RuleData {
  className: string;
  // The selector with the class as `&`: `&`, `&:hover`, `.dark &`.
  selector: string;
  // Outermost first, as printed: `@media (width >= 768px)`.
  atRules: string[];
  property: string;
  // The declaration's values, fallbacks first.
  values: string[];
  important: boolean;
  // Longhands the property covers, for shorthands pre.style can't expand.
  covers: string[];
  specificity: [ids: number, classes: number, types: number];
  // Its position in the CSS file.
  order: number;
}

// The conditions to read the styles under. Without any, only rules that
// always apply count; with `modifier: ':hover'`, rules for `&:hover` count
// too, as they would while the element is hovered.
export interface StyleOptions {
  // A selector variant, such as `:hover`, `::before`, or `.dark &`. Without
  // `&`, it's added to the element (`:hover` is `&:hover`).
  modifier?: string;
  // A media query that matches, such as `(min-width: 768px)`.
  media?: string;
  // A `@supports` condition that holds.
  supports?: string;
  // A container query that matches, such as `(width > 400px)`.
  container?: string;
  // Other at-rules that apply, in full: `'@starting-style'`, `'@layer base'`.
  atRules?: string[];
}

// The rule that sets a property, as the cascade picks it.
export interface StyleRule {
  // The property the rule sets: the one asked for, or a shorthand covering it.
  property: string;
  // The value the browser uses (the last of any fallbacks).
  value: string;
  // Earlier values, for browsers without support for `value`.
  fallbacks: string[];
  important: boolean;
  className: string;
  selector: string;
  atRules: string[];
}

export interface StyleRules {
  [property: string]: StyleRule & {
    // Rules for the same property that lose to it, winner's opponents first
    // to last in the cascade.
    overridden: StyleRule[];
  };
}

// An element, or a class string.
export type StyleTarget = string | { getAttribute(name: string): string | null };

const SELF = '.preStyleSelf';

// Prints CSS with Lightning CSS, as the compiler does, so text written in a
// test compares equal to the plugin's.
const printed = (css: string) =>
  new TextDecoder().decode(
    transform({ filename: 'test.css', code: new TextEncoder().encode(css) }).code,
  );

const cache = new Map<string, string>();
const memo = (key: string, make: () => string) => {
  let value = cache.get(key);
  if (value === undefined) cache.set(key, (value = make()));
  return value;
};

function normalSelector(modifier: string): string {
  const selector = modifier.includes('&') ? modifier : `&${modifier}`;
  return memo(`s${selector}`, () => {
    try {
      const code = printed(`${selector.replaceAll('&', SELF)} { color: red }`);
      return code.slice(0, code.indexOf(' {')).replaceAll(SELF, '&');
    } catch {
      throw new TypeError(`pre.style: \`${modifier}\` isn't a valid selector.`);
    }
  });
}

function normalAtRule(atRule: string): string {
  return memo(`a${atRule}`, () => {
    try {
      const code = printed(`${atRule} { ${SELF} { color: red } }`);
      return code.slice(0, code.indexOf(' {'));
    } catch {
      throw new TypeError(`pre.style: \`${atRule}\` isn't a valid at-rule.`);
    }
  });
}

// A value as the compiler would print it, or as written if Lightning CSS
// can't read it for the property.
function normalValue(property: string, value: string): string {
  return memo(`v${property}\0${value}`, () => {
    try {
      const code = printed(`${SELF} { ${property}: ${value} }`);
      const match = /\{\s*([^:]+):\s*([\s\S]*?);?\s*\}/.exec(code);
      return match !== null && match[1].trim() === property ? match[2].trim() : value.trim();
    } catch {
      return value.trim();
    }
  });
}

function conditions(options: StyleOptions = {}) {
  const atRules = new Set<string>();
  if (options.media !== undefined) atRules.add(normalAtRule(`@media ${options.media}`));
  if (options.supports !== undefined) atRules.add(normalAtRule(`@supports ${options.supports}`));
  if (options.container !== undefined) atRules.add(normalAtRule(`@container ${options.container}`));
  for (const atRule of options.atRules ?? []) atRules.add(normalAtRule(atRule));
  const modifier = options.modifier === undefined ? null : normalSelector(options.modifier);
  return { atRules, modifier };
}

function describe(options: StyleOptions = {}): string {
  const parts = [
    options.modifier !== undefined && `with ${options.modifier}`,
    options.media !== undefined && `in @media ${options.media}`,
    options.supports !== undefined && `in @supports ${options.supports}`,
    options.container !== undefined && `in @container ${options.container}`,
    ...(options.atRules ?? []).map((atRule) => `in ${atRule}`),
  ].filter(Boolean);
  return parts.length > 0 ? ` ${parts.join(' ')}` : '';
}

// Whether `a` wins over `b` in the cascade: `!important`, then specificity,
// then the later rule in the CSS file.
function beats(a: RuleData, b: RuleData): boolean {
  if (a.important !== b.important) return a.important;
  for (let i = 0; i < 3; i++)
    if (a.specificity[i] !== b.specificity[i]) return a.specificity[i] > b.specificity[i];
  return a.order > b.order;
}

const ruleOf = (data: RuleData): StyleRule => ({
  property: data.property,
  value: data.values.at(-1)!,
  fallbacks: data.values.slice(0, -1),
  important: data.important,
  className: data.className,
  selector: data.selector,
  atRules: data.atRules,
});

const show = (rule: StyleRule) =>
  `.${rule.className} (${rule.property}: ${rule.value}${rule.important ? ' !important' : ''})`;

function classesOf(target: StyleTarget): string[] {
  if (typeof target === 'string') return target.split(/\s+/).filter(Boolean);
  if (target !== null && typeof target === 'object' && typeof target.getAttribute === 'function')
    return (target.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
  throw new TypeError('pre.style: expected an element or a class string.');
}

interface MatcherContext {
  isNot: boolean;
  equals(a: unknown, b: unknown): boolean;
}

const isAsymmetric = (value: unknown) =>
  value !== null &&
  typeof value === 'object' &&
  typeof (value as { asymmetricMatch?: unknown }).asymmetricMatch === 'function';

// Test helpers bound to a project's rules.
export function createStyleTesting(rules: RuleData[]) {
  const byClass = new Map(rules.map((rule) => [rule.className, rule]));

  // The rules an element's classes have that apply under the conditions,
  // last in the cascade first.
  function applying(target: StyleTarget, options?: StyleOptions): RuleData[] {
    const { atRules, modifier } = conditions(options);
    const found: RuleData[] = [];
    for (const name of classesOf(target)) {
      const rule = byClass.get(name);
      if (rule === undefined) continue;
      if (rule.selector !== '&' && rule.selector !== modifier) continue;
      if (!rule.atRules.every((atRule) => atRules.has(atRule))) continue;
      found.push(rule);
    }
    return found.toSorted((a, b) => (beats(a, b) ? -1 : beats(b, a) ? 1 : 0));
  }

  const forProperty = (found: RuleData[], property: string) =>
    found.filter((rule) => rule.property === property || rule.covers.includes(property));

  // The rule that sets `property` on the element, as the browser's cascade
  // picks it from the element's classes, or undefined if none does.
  function styleRule(
    target: StyleTarget,
    property: string,
    options?: StyleOptions,
  ): StyleRule | undefined {
    const [winner] = forProperty(applying(target, options), property);
    return winner === undefined ? undefined : ruleOf(winner);
  }

  // Every property the element's classes set, each with the rule that wins
  // and the ones it overrides.
  function stylesOf(target: StyleTarget, options?: StyleOptions): StyleRules {
    const styles: StyleRules = {};
    for (const rule of applying(target, options)) {
      const existing = styles[rule.property];
      if (existing === undefined) styles[rule.property] = { ...ruleOf(rule), overridden: [] };
      else existing.overridden.push(ruleOf(rule));
    }
    return styles;
  }

  // `expect(element).toHaveStyleRule(property, value?, options?)`: whether
  // the rule that wins for `property` has `value` (a string, a RegExp, or an
  // asymmetric matcher such as `expect.stringContaining`). Without a value,
  // whether any rule sets it.
  function toHaveStyleRule(
    this: MatcherContext,
    received: StyleTarget,
    property: string,
    expected?: unknown,
    options?: StyleOptions,
  ) {
    const found = forProperty(applying(received, options), property).map(ruleOf);
    const [winner, ...losers] = found;
    const where = describe(options);
    const matches = (rule: StyleRule) => {
      if (expected instanceof RegExp) return expected.test(rule.value);
      if (isAsymmetric(expected)) return this.equals(rule.value, expected);
      const text = String(expected);
      return (
        rule.value === text ||
        normalValue(rule.property, rule.value) === normalValue(property, text)
      );
    };
    const pass = winner !== undefined && (expected === undefined || matches(winner));
    const wanted =
      expected === undefined
        ? ''
        : ` ${expected instanceof RegExp ? expected : JSON.stringify(expected)}`;

    const message = () => {
      if (this.isNot)
        return expected === undefined
          ? `Expected no pre.style rule to set ${property}${where}, but ${show(winner!)} does.`
          : `Expected ${property}${where} not to be${wanted}, but ${show(winner!)} sets it.`;
      if (winner === undefined) {
        const longhands = applying(received, options).filter((rule) =>
          rule.property.startsWith(`${property}-`),
        );
        const hint =
          longhands.length > 0
            ? ` pre.style expands shorthands into longhands, so check one of them, such as ${longhands[0].property}.`
            : '';
        return `Expected a pre.style rule to set ${property}${where}, but none of the element's classes do.${hint}`;
      }
      const lost = losers.find(matches);
      let because = '';
      if (lost !== undefined) {
        const why =
          winner.important !== lost.important
            ? 'which is !important'
            : winner.selector !== lost.selector
              ? 'which has a more specific selector'
              : 'which comes later in the CSS';
        // `cn` resolves conflicts between classes with the same conditions.
        const sameConditions =
          winner.selector === lost.selector && winner.atRules.join() === lost.atRules.join();
        because = ` ${show(lost)} is on the element too, but loses to it, ${why}.${sameConditions ? ' To have the later class in the class string win, combine them with `cn`.' : ''}`;
      }
      return `Expected ${property}${where} to be${wanted}, but it's ${JSON.stringify(winner.value)}, from ${show(winner)}.${because}`;
    };
    return { pass, message, actual: winner?.value, expected };
  }

  return { styleRule, stylesOf, matchers: { toHaveStyleRule } };
}
