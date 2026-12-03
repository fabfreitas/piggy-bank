import {
  Armchair, Baby, Banknote, Bike, Bitcoin, Car, ChartLine, CircleCheck, Gift, GraduationCap, Hammer, HeartPulse, House, Landmark,
  Laptop, Monitor, Moon, PawPrint, PiggyBank, Plane, ReceiptEuro, Shield, Smartphone, Sun, TrendingDown, TrendingUp, Umbrella, User, Users, Vault, Wallet,
  WalletCards,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { monthName } from '../../shared/date.ts';
import type { Goal, Payment } from '../../shared/goal.ts';
import { percentOf, percentText } from '../../shared/money.ts';
import type { Objective, Ownership, PiggyIcon, SourceType } from '../../shared/types.ts';
import { useFormat } from '../lib/app.tsx';
import { setTheme, useTheme, type Theme } from '../lib/theme.ts';

export const PIGGY_GLYPHS: Record<PiggyIcon, LucideIcon> = {
  'piggy-bank': PiggyBank, shield: Shield, car: Car, plane: Plane, house: House, 'graduation-cap': GraduationCap,
  armchair: Armchair, gift: Gift, hammer: Hammer, 'heart-pulse': HeartPulse, bike: Bike, laptop: Laptop,
  'paw-print': PawPrint, baby: Baby, umbrella: Umbrella, wallet: Wallet, 'receipt-euro': ReceiptEuro,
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

/** Light, dark or the system's. As icons alone, each keeps its name for screen readers and as a tooltip. */
export function ThemeChoice({ iconOnly = false }: { iconOnly?: boolean }) {
  const theme = useTheme();
  const option = (key: Theme, Icon: LucideIcon, label: string): [Theme, ReactNode, string?] =>
    [key, <><Icon aria-hidden="true" />{!iconOnly && label}</>, iconOnly ? label : undefined];
  return (
    <div className="theme-choice">
      <Segmented label="Tema" value={theme} onChange={setTheme}
        options={[option('system', Monitor, 'Sistema'), option('light', Sun, 'Claro'), option('dark', Moon, 'Escuro')]} />
    </div>
  );
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Piggy Bank`;
  }, [title]);
}

export function PageHeader({ title, intro, children }: { title: string; intro?: ReactNode; children?: ReactNode }) {
  useTitle(title);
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

const TICKS = 40;

/** A share drawn as a row of ticks, the last filled one standing taller under its figure. */
export function Ticks({ percent, text, label, done = false, over = false }: {
  percent: number; text: string; label: string; done?: boolean; over?: boolean;
}) {
  const shown = Math.max(0, Math.min(percent, 100));
  const filled = shown === 0 ? 0 : Math.max(1, Math.round((shown / 100) * TICKS));
  return (
    <div className={`ticks${done ? ' ticks--done' : ''}${over ? ' ticks--over' : ''}`} role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={shown} aria-valuetext={text}>
      {/* the figure follows the last filled tick, staying inside both ends */}
      <strong aria-hidden="true" style={{ left: `${shown}%`, translate: `-${shown}% 0` }}>{text}</strong>
      <span aria-hidden="true">
        {Array.from({ length: TICKS }, (_, i) => (
          <i key={i} className={i < filled ? (i === filled - 1 ? 'ticks__on ticks__last' : 'ticks__on') : undefined} />
        ))}
      </span>
    </div>
  );
}

/** A reached goal; for one paid in installments, the debt paid off. */
export function CompletedBadge({ objective }: { objective: Objective }) {
  return (
    <span className="badge badge--good">
      <CircleCheck aria-hidden="true" />{objective === 'installment' ? 'Quitado' : 'Concluído'}
    </span>
  );
}

export const PACES = { 'on-track': 'No ritmo', behind: 'Atrasado' } as const;

/** How a goal is doing. Nothing for a goal that cannot be judged yet. */
export function PaceBadge({ goal }: { goal: Goal }) {
  if (goal.pace === 'on-track') return <span className="badge badge--good"><TrendingUp aria-hidden="true" />{PACES['on-track']}</span>;
  if (goal.pace === 'behind') return <span className="badge badge--warning"><TrendingDown aria-hidden="true" />{PACES.behind}</span>;
  return null;
}

/** Where this month's installment stands: due, paid, or late. */
export function paymentText(payment: Payment): string {
  const parcel = `Parcela de ${monthName(payment.dueOn)}`;
  const day = Number(payment.dueOn.slice(8));
  if (payment.paid) return `${parcel} paga`;
  return payment.late ? `${parcel} venceu dia ${day} e não foi paga` : `${parcel} vence dia ${day}`;
}

/** What a goal asks for each month, in a few words. */
export function PaceNote({ goal }: { goal: Goal }) {
  const { money } = useFormat();
  if (goal.overdue) return <span className="muted small">A data da meta passou</span>;
  if (goal.payment) return <span className="muted small">{paymentText(goal.payment)}</span>;
  if (goal.monthlyNeededMinor === null) return null;
  // The short goal row gives the first words their own line, and the amount stays with its unit.
  return <span className="muted small"><span className="pace-lead">Precisa de </span>{money(goal.monthlyNeededMinor)} por{'\u00a0'}mês</span>;
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: [T, ReactNode, string?][]; onChange: (value: T) => void;
}) {
  const group = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ width: number; height: number; translate: string } | null>(null);
  // The highlight is one element that travels to the chosen button, wherever the layout put it.
  useLayoutEffect(() => {
    const buttons = [...group.current!.querySelectorAll('button')];
    const place = () => {
      const chosen = buttons.find((b) => b.getAttribute('aria-pressed') === 'true');
      // A hidden control has no size; the highlight comes back, already in place, once it has one.
      setThumb(chosen?.offsetWidth
        ? { width: chosen.offsetWidth, height: chosen.offsetHeight, translate: `${chosen.offsetLeft}px ${chosen.offsetTop}px` }
        : null);
    };
    place();
    const resized = new ResizeObserver(place);
    [group.current!, ...buttons].forEach((el) => resized.observe(el));
    return () => resized.disconnect();
  }, [value, options.length]);
  return (
    <div className="segmented" role="group" aria-label={label} ref={group}>
      {thumb && <span className="segmented__thumb" style={thumb} aria-hidden="true" />}
      {options.map(([key, content, name]) => (
        <button key={key} type="button" aria-pressed={key === value} aria-label={name} title={name} onClick={() => onChange(key)}>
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
