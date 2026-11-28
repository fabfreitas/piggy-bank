import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session, Snapshot } from '../shared/types.ts';
import { ActionDialog } from './components/actions.tsx';
import { More, Shell } from './components/Shell.tsx';
import { Empty } from './components/ui.tsx';
import { ApiError, request } from './lib/api.ts';
import { AppContext, type Action, type AppState } from './lib/app.tsx';
import { listenForChanges } from './lib/live.ts';
import { useMask } from './lib/privacy.ts';
import { jumpTo, Link, usePath } from './lib/router.tsx';
import { withTransition } from './lib/transition.ts';
import { Admin } from './screens/Admin.tsx';
import { Auth } from './screens/Auth.tsx';
import { Dashboard } from './screens/Dashboard.tsx';
import { Piggies } from './screens/Piggies.tsx';
import { PiggyDetail } from './screens/PiggyDetail.tsx';
import { Plan } from './screens/Plan.tsx';
import { Reports } from './screens/Reports.tsx';
import { Settings } from './screens/Settings.tsx';
import { SourceDetail, Sources } from './screens/Sources.tsx';
import { Transactions } from './screens/Transactions.tsx';

/** A space of your own, or one an owner opened to administrators. */
type View = { spaceId: string } | { grantId: string };

const SPACE_KEY = 'piggy.space';

const viewPath = (view: View) => ('grantId' in view ? `/api/support/${view.grantId}` : `/api/spaces/${view.spaceId}`);
const SUPPORT_ENDED = 'O acesso de suporte a esse espaço terminou.';

function initialView(session: Session): View {
  const saved = localStorage.getItem(SPACE_KEY);
  const space = session.spaces.find((s) => s.id === saved) ?? session.spaces[0];
  return { spaceId: space?.id ?? '' };
}

function Screen() {
  const path = usePath();
  const [, section, id] = path.split('/');
  switch (section) {
    case '': return <Dashboard />;
    case 'piggy-banks': return id ? <PiggyDetail key={id} id={id} /> : <Piggies key="all" sharedOnly={false} />;
    case 'shared': return <Piggies key="shared" sharedOnly />;
    case 'plan': return <Plan />;
    case 'sources': return id ? <SourceDetail key={id} id={id} /> : <Sources />;
    case 'transactions': return <Transactions />;
    case 'reports': return <Reports />;
    case 'settings': return <Settings />;
    case 'admin': return <Admin />;
    case 'more': return <More />;
    default:
      return (
        <div className="panel">
          <Empty title="Página não encontrada" detail="Não há nada neste endereço.">
            <Link to="/" className="btn">Ir para a visão geral</Link>
          </Empty>
        </div>
      );
  }
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [view, setView] = useState<View | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const mask = useMask();
  /** The newest reading asked for, and the one on screen. */
  const latest = useRef(0);
  const applied = useRef(0);
  /** The view being shown or on its way. */
  const wanted = useRef<View | null>(null);
  /** The space whose figures are on screen. */
  const shownSpace = useRef('');
  /** The view whose figures are on screen, by its address. */
  const onScreen = useRef('');
  /** A space being opened for support, and whether it changed before it arrived. */
  const opening = useRef<{ path: string; changed: boolean } | null>(null);
  const signedIn = useRef<string | undefined>(undefined);

  /** Takes the figures off the screen, along with any dialog about them. */
  const clearView = useCallback(() => {
    wanted.current = null;
    shownSpace.current = '';
    onScreen.current = '';
    opening.current = null;
    setView(null);
    setSnap(null);
    setAction(null);
  }, []);

  const accept = useCallback((next: Session) => {
    // Someone else signed in from another tab of this browser: nothing on screen is theirs.
    const replaced = signedIn.current !== undefined && next.user !== null && next.user.id !== signedIn.current;
    signedIn.current = next.user?.id;
    setSession(next);
    setFailure('');
    if (!next.user || replaced) clearView();
    if (replaced) jumpTo('/');
    if (next.user) setView((v) => v ?? initialView(next));
  }, [clearView]);

  const reloadSession = useCallback(async () => {
    try {
      accept(await request<Session>('/api/session'));
    } catch (e) {
      setFailure((e as Error).message);
    }
  }, [accept]);

  useEffect(() => { void reloadSession(); }, [reloadSession]);

  /** Closes a view this person may no longer open. If it was on screen, goes to `to` and says why. */
  const leave = useCallback((why: string, to: string) => {
    if (shownSpace.current) {
      jumpTo(to);
      setMessage(why);
    }
    localStorage.removeItem(SPACE_KEY);
    clearView();
    return reloadSession();
  }, [clearView, reloadSession]);

  const load = useCallback(async function read(target: View): Promise<void> {
    const ticket = ++latest.current;
    const path = viewPath(target);
    // Opening a space for support is logged as a visit. Reading again the one on screen says so.
    const again = 'grantId' in target && onScreen.current === path;
    const first = 'grantId' in target && !again ? { path, changed: false } : null;
    if (first) opening.current = first;
    const elsewhere = () => !wanted.current || viewPath(wanted.current) !== path;
    // Nothing older than what is on screen, and nothing from a view left behind, may appear.
    const stale = () => ticket < applied.current || elsewhere();
    try {
      const next = await request<Snapshot>(again ? `${path}/refresh` : path);
      if (stale()) return;
      onScreen.current = path;
      const apply = () => {
        // The arrival of a new space is animated, and a newer reading may have got in first.
        if (stale()) return;
        applied.current = ticket;
        setSnap(next);
        setFailure('');
      };
      // Figures refreshed in place appear at once; another space arrives like a new page.
      if (shownSpace.current === next.space.id) apply();
      else {
        shownSpace.current = next.space.id;
        withTransition(apply);
      }
      if (first?.changed) {
        // From here on the space is on screen, so a later change is read straight away.
        opening.current = null;
        await read(target);
      }
    } catch (e) {
      if (ticket !== latest.current || elsewhere()) return;
      if (e instanceof ApiError && e.status === 401) return reloadSession();
      if (e instanceof ApiError && (e.status === 404 || e.status === 403)) {
        return 'grantId' in target ? leave(SUPPORT_ENDED, '/admin') : leave('Você não tem mais acesso a esse espaço.', '/');
      }
      setFailure((e as Error).message);
    } finally {
      if (opening.current === first) opening.current = null;
    }
  }, [reloadSession, leave]);

  useEffect(() => {
    wanted.current = view;
    if (view) void load(view);
  }, [view, load]);

  /** Brings the screen up to date after the server reports a change. */
  const sync = useCallback(async () => {
    const next = await request<Session>('/api/session');
    accept(next);
    const target = wanted.current;
    if (!next.user || !target) return;
    if ('grantId' in target) {
      // Asking as someone who is no longer an administrator would go to the audit log.
      if (next.user.systemRole !== 'admin') return leave(SUPPORT_ENDED, '/');
      // The opening is on its way, and a second one would count as another visit.
      if (opening.current?.path === viewPath(target)) {
        opening.current.changed = true;
        return;
      }
    }
    return load(target);
  }, [accept, load, leave]);

  const userId = session?.user?.id;
  useEffect(() => (userId ? listenForChanges(sync) : undefined), [userId, sync]);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 5000);
    return () => clearTimeout(timer);
  }, [message]);

  if (failure && !snap) {
    return (
      <main className="auth">
        <div className="auth__card">
          <h1>O Piggy Bank não abriu</h1>
          <p className="muted">{failure}</p>
          <button type="button" className="btn btn--primary" onClick={() => (view ? load(view) : reloadSession())}>Tentar de novo</button>
        </div>
      </main>
    );
  }
  if (!session) return <p className="loading" role="status">Carregando o Piggy Bank</p>;
  if (!session.user) return <Auth setup={session.needsSetup} onSession={(s) => { jumpTo('/'); accept(s); }} />;
  if (!snap || !view) return <p className="loading" role="status">Carregando seus valores</p>;

  const state: AppState = {
    session,
    user: session.user,
    snap,
    open: setAction,
    toast: setMessage,
    reloadSession,
    refresh: () => load(view),
    async command(type, payload, done, opId) {
      try {
        const result = await request<Record<string, unknown>>('/api/commands', { type, payload, operationId: opId });
        // A new space is loaded by switching to it.
        if (type !== 'space.create') await load(view);
        if (done) setMessage(done);
        return result;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) await reloadSession();
        // Figures may have moved under this form; show the current ones.
        else if (e instanceof ApiError && e.status === 409) await load(view);
        throw e;
      }
    },
    setSpace(spaceId) {
      localStorage.setItem(SPACE_KEY, spaceId);
      setAction(null);
      setView({ spaceId });
    },
    openSupport(grantId) {
      // Asked for by the person, so it is an opening even if this space is on screen.
      onScreen.current = '';
      setView({ grantId });
      jumpTo('/');
    },
    signOut() {
      request<Session>('/api/logout', {}).then((s) => withTransition(() => {
        // Filters and places remembered in this tab belong to the person leaving.
        sessionStorage.clear();
        jumpTo('/');
        accept(s);
      }), (e) => setMessage(e.message));
    },
  };

  return (
    <AppContext.Provider value={state}>
      {/* A screen starts afresh in another space, with that space's own filters. */}
      <Shell><Screen key={snap.space.id} /></Shell>
      {action && <ActionDialog key={`${action.type}-${snap.space.id}`} action={action} />}
      <div className="toast" role="status" aria-live="polite">{message && <p>{mask(message)}</p>}</div>
    </AppContext.Provider>
  );
}
