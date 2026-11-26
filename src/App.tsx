import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session, Snapshot } from '../shared/types.ts';
import { ActionDialog } from './components/actions.tsx';
import { More, Shell } from './components/Shell.tsx';
import { Empty } from './components/ui.tsx';
import { ApiError, request } from './lib/api.ts';
import { AppContext, type Action, type AppState } from './lib/app.tsx';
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
  const latest = useRef(0);
  /** The space whose figures are on screen. */
  const shownSpace = useRef('');

  const accept = useCallback((next: Session) => {
    setSession(next);
    setFailure('');
    if (!next.user) {
      shownSpace.current = '';
      setView(null);
      setSnap(null);
      setAction(null);
    } else {
      setView((v) => v ?? initialView(next));
    }
  }, []);

  const reloadSession = useCallback(async () => {
    try {
      accept(await request<Session>('/api/session'));
    } catch (e) {
      setFailure((e as Error).message);
    }
  }, [accept]);

  useEffect(() => { void reloadSession(); }, [reloadSession]);

  const load = useCallback(async (target: View) => {
    const ticket = ++latest.current;
    try {
      const path = 'grantId' in target ? `/api/support/${target.grantId}` : `/api/spaces/${target.spaceId}`;
      const next = await request<Snapshot>(path);
      // A slower, older request must not replace a newer one.
      if (ticket !== latest.current) return;
      const apply = () => {
        setSnap(next);
        setFailure('');
      };
      // Figures refreshed in place appear at once; another space arrives like a new page.
      if (shownSpace.current === next.space.id) apply();
      else {
        shownSpace.current = next.space.id;
        withTransition(apply);
      }
    } catch (e) {
      if (ticket !== latest.current) return;
      if (e instanceof ApiError && e.status === 401) return reloadSession();
      if (e instanceof ApiError && (e.status === 404 || e.status === 403)) {
        // The space is no longer open to this person.
        localStorage.removeItem(SPACE_KEY);
        shownSpace.current = '';
        setView(null);
        setSnap(null);
        return reloadSession();
      }
      setFailure((e as Error).message);
    }
  }, [reloadSession]);

  useEffect(() => { if (view) void load(view); }, [view, load]);

  // Someone else may have changed a shared space while this tab was in the background.
  useEffect(() => {
    const refocus = () => { if (view && 'spaceId' in view && document.visibilityState === 'visible') void load(view); };
    document.addEventListener('visibilitychange', refocus);
    return () => document.removeEventListener('visibilitychange', refocus);
  }, [view, load]);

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
      <div className="toast" role="status" aria-live="polite">{message && <p>{message}</p>}</div>
    </AppContext.Provider>
  );
}
