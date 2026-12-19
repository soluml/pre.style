import { cn, css } from '@pre.style/core';
import { button, card, title, 'primary-button' as primary } from './button.pre.css';
import * as theme from './theme.pre.scss';

const composed = css`
  composes: surface from './theme.pre.scss';
  padding-top: 0;
`;

document.body.className = cn(button, theme.surface);
document.body.dataset.primary = cn(primary, window.location.hash);
document.body.dataset.card = card;
document.body.dataset.title = title;
document.body.dataset.composed = composed;
