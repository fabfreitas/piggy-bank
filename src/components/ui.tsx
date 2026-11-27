import {
  Armchair, Baby, Banknote, Bike, Bitcoin, Car, ChartLine, CircleCheck, Gift, GraduationCap, Hammer, HeartPulse, House, Landmark,
  Laptop, PawPrint, PiggyBank, Plane, Shield, Smartphone, TrendingDown, TrendingUp, Umbrella, User, Users, Vault, Wallet,
  WalletCards,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { Goal } from '../../shared/goal.ts';
import { percentOf, percentText } from '../../shared/money.ts';
import type { Ownership, Piggy, PiggyIcon, SourceType } from '../../shared/types.ts';
import { useFormat } from '../lib/app.tsx';

export const PIGGY_GLYPHS: Record<PiggyIcon, LucideIcon> = {
  'piggy-bank': PiggyBank, shield: Shield, car: Car, plane: Plane, house: House, 'graduation-cap': GraduationCap,
  armchair: Armchair, gift: Gift, hammer: Hammer, 'heart-pulse': HeartPulse, bike: Bike, laptop: Laptop,
  'paw-print': PawPrint, baby: Baby, umbrella: Umbrella, wallet: Wallet,
};

export const SOURCE_GLYPHS: Record<SourceType, LucideIcon> = {
  bank: Landmark, digital_bank: Smartphone, cash: Banknote, crypto: Bitcoin, investment: ChartLine,
  savings: Vault, other: WalletCards,
};

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="logo">
      <img src="/favicon.svg" alt="" width="32" height="32" />
      {!compact && <span>Piggy Bank</span>}
    </span>
  );
}

export function Glyph({ icon: Icon, size = 'md' }: { icon: LucideIcon; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={`glyph glyph--${size}`} aria-hidden="true">
      <Icon />
    </span>
  );
}

export function PageHeader({ title, intro, children }: { title: string; intro?: ReactNode; children?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Piggy Bank`;
  }, [title]);
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {intro && <p className="muted">{intro}</p>}
      </div>
      {children && <div className="page-head__actions">{children}</div>}
    </header>
  );
}

export function Panel({ title, action, children, className = '' }: {
  title?: string; action?: ReactNode; children: ReactNode; className?: string;
}) {
  const id = useId();
  return (
    <section className={`panel ${className}`} aria-labelledby={title ? id : undefined}>
      {title && (
        <div className="panel__head">
          <h2 id={id}>{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p className="muted">{detail}</p>
      {children}
    </div>
  );
}

export function OwnershipBadge({ ownership }: { ownership: Ownership }) {
  return ownership === 'shared' ? (
    <span className="badge badge--shared"><Users aria-hidden="true" />Compartilhado</span>
  ) : (
    <span className="badge"><User aria-hidden="true" />Pessoal</span>
  );
}

const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export function Avatar({ name }: { name: string }) {
  return <span className="avatar" title={name} aria-hidden="true">{initials(name)}</span>;
}

export function AvatarStack({ names }: { names: string[] }) {
  return (
    <span className="avatars" role="img" aria-label={`Membros: ${names.join(', ')}`}>
      {names.slice(0, 4).map((n) => <Avatar key={n} name={n} />)}
      {names.length > 4 && <span className="avatar">+{names.length - 4}</span>}
    </span>
  );
}

export function Progress({ value, target, label }: { value: number; target: number; label: string }) {
  const percent = percentOf(value, target);
  return (
    <div
      className={`progress${value >= target ? ' progress--done' : ''}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(percent, 100)}
      aria-valuetext={`${percentText(value, target)} da meta`}
    >
      <span style={{ width: `${Math.min(percent, 100)}%` }} />
    </div>
  );
}

/** A goal's progress as a ring. Without a target there is nothing to fill, so its icon stands there. */
export function GoalRing({ piggy }: { piggy: Piggy }) {
  const { targetMinor, goal, icon, name } = piggy;
  if (targetMinor === null) {
    const Icon = PIGGY_GLYPHS[icon];
    return <span className="goal-ring goal-ring--open" aria-hidden="true"><Icon /></span>;
  }
  const filled = Math.min(percentOf(goal.savedMinor, targetMinor), 100);
  const text = percentText(goal.savedMinor, targetMinor);
  return (
    <div
      className={`goal-ring${goal.completed ? ' goal-ring--done' : ''}`}
      role="progressbar"
      aria-label={`Progresso de ${name}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={filled}
      aria-valuetext={`${text} da meta`}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="goal-ring__track" cx="50" cy="50" r="44" />
        {/* pathLength makes the dash a percentage; at nothing, the round cap would still draw a dot */}
        <circle className="goal-ring__fill" cx="50" cy="50" r="44" pathLength="100" transform="rotate(-90 50 50)"
          strokeDasharray="100" strokeDashoffset={100 - filled} opacity={filled > 0 ? 1 : 0} />
      </svg>
      <strong aria-hidden="true">{text}</strong>
    </div>
  );
}

export function CompletedBadge() {
  return <span className="badge badge--good"><CircleCheck aria-hidden="true" />Concluído</span>;
}

export const PACES = { 'on-track': 'No ritmo', behind: 'Atrasado' } as const;

/** How a goal is doing. Nothing for a goal that cannot be judged yet. */
export function PaceBadge({ goal }: { goal: Goal }) {
  if (goal.pace === 'on-track') return <span className="badge badge--good"><TrendingUp aria-hidden="true" />{PACES['on-track']}</span>;
  if (goal.pace === 'behind') return <span className="badge badge--warning"><TrendingDown aria-hidden="true" />{PACES.behind}</span>;
  return null;
}

/** What a goal asks for each month, in a few words. */
export function PaceNote({ goal }: { goal: Goal }) {
  const { money } = useFormat();
  if (goal.overdue) return <span className="muted small">A data da meta passou</span>;
  if (goal.monthlyNeededMinor === null) return null;
  // The short goal row gives the first words their own line, and the amount stays with its unit.
  return <span className="muted small"><span className="pace-lead">Precisa de </span>{money(goal.monthlyNeededMinor)} por{'\u00a0'}mês</span>;
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: [T, ReactNode, string?][]; onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([key, content, name]) => (
        <button key={key} type="button" aria-pressed={key === value} aria-label={name} onClick={() => onChange(key)}>
          {content}
        </button>
      ))}
    </div>
  );
}

/** A button that opens a small panel; closes on Escape, outside click or when an item is chosen. */
export function Popover({ button, label, className = '', children }: {
  button: ReactNode; label: string; className?: string; children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      root.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return (
    <div className="popover" ref={root}>
      <button type="button" className={`popover__button ${className}`} aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)}>
        {button}
      </button>
      {open && <div className="popover__panel">{children(() => setOpen(false))}</div>}
    </div>
  );
}
