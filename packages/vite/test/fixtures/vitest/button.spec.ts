/// <reference types="@pre.style/vite/test" />
import { expect, test } from 'vitest';
import { cn } from '@pre.style/core';
import { styleRule, stylesOf } from 'virtual:pre.style/test';
import { base, button, danger } from './src/button.ts';

test('reads the winning rule of a rendered element', () => {
  const element = button(`${base} ${danger}`);
  // `base` is later in the CSS, so it wins whatever the class string order.
  expect(element).toHaveStyleRule('color', 'gray');
  expect(element).not.toHaveStyleRule('color', 'red');
  expect(element).toHaveStyleRule('color', 'black', { modifier: ':hover' });
  expect(element).toHaveStyleRule('color', 'blue', { media: '(min-width: 768px)' });
  expect(element).toHaveStyleRule('padding-top', expect.stringContaining('rem'));
  expect(element).toHaveStyleRule('padding-top');
  expect(element).not.toHaveStyleRule('margin-top');
});

test('cn makes the later class win', () => {
  expect(cn(base, danger)).toHaveStyleRule('color', 'red');
});

test('styleRule and stylesOf', () => {
  expect(styleRule(base, 'color')?.value).toBe('gray');
  expect(stylesOf(`${base} ${danger}`).color.overridden.map(({ value }) => value)).toEqual(['red']);
});

test('explains a value that lost', () => {
  expect(() => expect(`${base} ${danger}`).toHaveStyleRule('color', 'red')).toThrow(
    'Expected color to be "red", but it\'s "gray", from .',
  );
  expect(() => expect(`${base} ${danger}`).toHaveStyleRule('color', 'red')).toThrow(
    'combine them with `cn`.',
  );
});
