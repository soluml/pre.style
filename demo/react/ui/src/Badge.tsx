import { accent, badge, dot } from './Badge.pre.scss';

export function Badge({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'accent';
  children: React.ReactNode;
}) {
  return (
    <span className={tone === 'accent' ? accent : badge}>
      <span className={dot} />
      {children}
    </span>
  );
}
