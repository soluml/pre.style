// A plain CSS import, which doesn't make a pre.style stylesheet.
// oxlint-disable-next-line import/no-unassigned-import
import './global.css';
import { css } from '@pre.style/core';
import { button } from './button.pre.css';

export const primary = css`
  composes: base from '../shared/base.pre.css';
  color: red;
`;

export { button };
