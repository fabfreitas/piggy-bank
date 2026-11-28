import { TriangleAlert, X } from 'lucide-react';
import {
  createContext, useContext, useEffect, useId, useRef, useState,
  type FormEvent, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
} from 'react';
import { ApiError, operationId } from '../lib/api.ts';
import { useMask, useValuesHidden } from '../lib/privacy.ts';

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    if (!dialog.open) dialog.showModal();
    // React's autoFocus runs before the dialog is open, so the first field is focused here.
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => {
      dialog.close();
      opener?.focus?.();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="dialog__body">
        <div className="dialog__head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}><X aria-hidden="true" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export interface FormState {
  values: Record<string, any>;
  set: (key: string, value: unknown) => void;
  error: ApiError | null;
  busy: boolean;
  opId: string;
}

const FormContext = createContext<FormState | null>(null);

/** Fields compare by content: a list of access is a new object each time it is drawn. */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Holds field values, sends them once, and puts a refusal under its field.
 *
 * `follow` is for a form that shows what is recorded: if that changes while the
 * form is open, the fields nobody touched show the new values.
 */
export function useForm(initial: Record<string, any>, { follow = false } = {}) {
  const [values, setValues] = useState(initial);
  const [base, setBase] = useState(initial);
  if (follow) {
    const moved = Object.keys({ ...base, ...initial }).filter((key) => !same(base[key], initial[key]));
    if (moved.length) {
      setBase(initial);
      setValues((v) => ({
        ...v, ...Object.fromEntries(moved.filter((key) => same(v[key], base[key])).map((key) => [key, initial[key]])),
      }));
    }
  }
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [opId, setOpId] = useState(operationId);
  return {
    values,
    error,
    busy,
    opId,
    set: (key: string, value: unknown) => {
      setValues((v) => ({ ...v, [key]: value }));
      setError((e) => (e?.field === key ? null : e));
    },
    submit: (send: (values: Record<string, any>) => Promise<unknown>) => async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (busy) return;
      const form = event.currentTarget;
      setBusy(true);
      setError(null);
      try {
        await send(values);
        setOpId(operationId());
      } catch (caught) {
        const next = caught instanceof ApiError
          ? caught
          : new ApiError(0, { code: 'client', message: 'Não deu certo. Tente de novo.' });
        setError(next);
        requestAnimationFrame(() => {
          (form.querySelector<HTMLElement>('[aria-invalid="true"]') ?? form.querySelector<HTMLElement>('[role="alert"]'))?.focus();
        });
      } finally {
        setBusy(false);
      }
    },
  };
}

export function Form({ form, onSubmit, children, submit, pending = 'Salvando', onCancel, danger, disabled }: {
  form: FormState;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  children?: ReactNode;
  submit: string;
  /** The button's words while the request is on its way. */
  pending?: string;
  onCancel?: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const mask = useMask();
  const [orphan, setOrphan] = useState<ApiError | null>(null);
  // An error whose field is not on screen is shown for the whole form.
  useEffect(() => {
    const field = form.error?.field;
    const onScreen = field !== undefined && ref.current?.querySelector(`[name="${field}"]`);
    setOrphan(onScreen ? null : form.error);
  }, [form.error]);
  return (
    <FormContext.Provider value={form}>
      <form ref={ref} className="form" onSubmit={onSubmit} noValidate>
        {children}
        {orphan && orphan === form.error && <Alert>{mask(orphan.message)}</Alert>}
        <div className="form__actions">
          {onCancel && <button type="button" className="btn" onClick={onCancel}>Cancelar</button>}
          <button type="submit" className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`} disabled={form.busy || disabled}>
            {form.busy ? pending : submit}
          </button>
        </div>
      </form>
    </FormContext.Provider>
  );
}

export function Alert({ children, tone = 'critical' }: { children: ReactNode; tone?: 'critical' | 'warning' | 'info' }) {
  return (
    <div className={`alert alert--${tone}`} role={tone === 'critical' ? 'alert' : 'status'} tabIndex={-1}>
      <TriangleAlert aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

function useField(name: string, hint?: ReactNode) {
  const form = useContext(FormContext);
  if (!form) throw new Error('A field needs a form');
  const id = useId();
  const mask = useMask();
  const error = form.error?.field === name ? mask(form.error.message) : null;
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined;
  return { form, id, error, props: { id, name, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy } };
}

function Field({ id, label, error, hint, children }: {
  id: string; label: ReactNode; error: string | null; hint?: ReactNode; children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && <p className="field__error" id={`${id}-error`}>{error}</p>}
      {hint && <p className="field__hint" id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'name'> & { name: string; label: ReactNode; hint?: ReactNode };

export function Input({ name, label, hint, ...rest }: InputProps) {
  const f = useField(name, hint);
  return (
    <Field id={f.id} label={label} error={f.error} hint={hint}>
      <input {...rest} {...f.props} value={f.form.values[name] ?? ''} onChange={(e) => f.form.set(name, e.target.value)} />
    </Field>
  );
}

/**
 * While values are hidden, an amount reads as asterisks except as it is typed.
 * The field keeps its value; typing over the asterisks replaces it.
 */
export function AmountInput({ name, label, hint, currency, ...rest }: InputProps & { currency: string }) {
  const f = useField(name, hint);
  const hidden = useValuesHidden();
  const [typing, setTyping] = useState(false);
  useEffect(() => setTyping(false), [hidden]);
  const value: string = f.form.values[name] ?? '';
  const veiled = hidden && !typing && value !== '';
  return (
    <Field id={f.id} label={<>{label} <span className="muted">({currency})</span></>} error={f.error} hint={hint}>
      <input {...rest} {...f.props} inputMode="decimal" autoComplete="off" value={veiled ? '****' : value}
        onFocus={(e) => veiled && e.target.select()}
        onBlur={() => setTyping(false)}
        onChange={(e) => {
          setTyping(true);
          f.form.set(name, veiled ? e.target.value.replaceAll('*', '') : e.target.value);
        }} />
    </Field>
  );
}

export function TextArea({ name, label, hint, rows = 2 }: { name: string; label: ReactNode; hint?: ReactNode; rows?: number }) {
  const f = useField(name, hint);
  return (
    <Field id={f.id} label={label} error={f.error} hint={hint}>
      <textarea {...f.props} rows={rows} value={f.form.values[name] ?? ''} onChange={(e) => f.form.set(name, e.target.value)} />
    </Field>
  );
}

export function Select({ name, label, hint, children, ...rest }:
  Omit<SelectHTMLAttributes<HTMLSelectElement>, 'name'> & { name: string; label: ReactNode; hint?: ReactNode }) {
  const f = useField(name, hint);
  return (
    <Field id={f.id} label={label} error={f.error} hint={hint}>
      <select {...rest} {...f.props} value={f.form.values[name] ?? ''} onChange={(e) => f.form.set(name, e.target.value)}>
        {children}
      </select>
    </Field>
  );
}

export const options = (record: Record<string, string>) =>
  Object.entries(record).map(([value, label]) => <option key={value} value={value}>{label}</option>);

export function Check({ name, children }: { name: string; children: ReactNode }) {
  const f = useField(name);
  return (
    <div className="field">
      <label className="check">
        <input type="checkbox" {...f.props} checked={Boolean(f.form.values[name])} onChange={(e) => f.form.set(name, e.target.checked)} />
        <span>{children}</span>
      </label>
      {f.error && <p className="field__error" id={`${f.id}-error`}>{f.error}</p>}
    </div>
  );
}
