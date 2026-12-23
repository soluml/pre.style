import { css } from '@pre.style/core';

// `danger` comes first, so its `color` is earlier in the CSS than `base`'s.
export const danger = css`
  color: red;
`;
export const base = css`
  color: gray;
  padding: 1rem;
  &:hover {
    color: black;
  }
  @media (min-width: 768px) {
    color: blue;
  }
`;

export function button(className: string): HTMLButtonElement {
  const element = document.createElement('button');
  element.className = className;
  return element;
}
