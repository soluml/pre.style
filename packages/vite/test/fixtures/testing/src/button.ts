import { css } from '@pre.style/core';
import { card } from './card.pre.css';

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
export const loud = css`
  color: purple !important;
`;
export const tall = css`
  height: 100%;
  height: 100svh;
`;
export const cardClass = card;
