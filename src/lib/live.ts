// Listens for the server saying that something changed. The message carries no
// data; the caller reads what it shows through the usual requests.

/** The server writes something every 20 seconds, so this long without a word means the connection is gone. */
const SILENCE_MS = 50_000;
const LONGEST_WAIT_MS = 15_000;

/**
 * Calls `refresh` whenever the data on screen may be out of date: on a change,
 * and each time the connection opens, which covers whatever happened meanwhile.
 * Returns the function that stops listening.
 *
 * Only a tab that can be seen stays connected. A browser allows about six
 * connections to one server over HTTP/1.1, shared by all its tabs.
 */
export function listenForChanges(refresh: () => Promise<unknown>): () => void {
  let source: EventSource | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let wait = 0;
  let heard = 0;
  let running = false;
  let again = false;
  let stopped = false;

  // One reading at a time; changes that arrive during it are covered by one more.
  const read = async () => {
    again = true;
    if (running) return;
    running = true;
    while (again && !stopped) {
      again = false;
      await refresh().catch(() => {});
    }
    running = false;
  };

  const disconnect = () => {
    clearTimeout(retry);
    retry = undefined;
    source?.close();
    source = null;
  };

  const connect = () => {
    disconnect();
    if (stopped || document.visibilityState !== 'visible') return;
    const next = new EventSource('/api/events');
    source = next;
    heard = Date.now();
    const on = (event: string, handle: () => void) => next.addEventListener(event, () => {
      if (source !== next) return;
      heard = Date.now();
      handle();
    });
    on('ready', () => {
      wait = 0;
      void read();
    });
    on('change', () => void read());
    on('ping', () => {});
    // The browser gives up for good after some failures, so trying again is done here.
    const lost = () => {
      disconnect();
      wait = Math.min(wait * 2 || 1000, LONGEST_WAIT_MS);
      retry = setTimeout(connect, wait);
      // Reading also finds out whether the session is over.
      void read();
    };
    on('error', lost);
    on('signed-out', lost);
  };

  const reconnect = () => {
    wait = 0;
    connect();
  };
  const shown = () => (document.visibilityState === 'visible' ? reconnect() : disconnect());
  // A computer waking from sleep may hold a connection that is dead without knowing it.
  const watch = setInterval(() => {
    if (source && Date.now() - heard > SILENCE_MS) reconnect();
  }, 5000);

  document.addEventListener('visibilitychange', shown);
  window.addEventListener('online', reconnect);
  connect();

  return () => {
    stopped = true;
    disconnect();
    clearInterval(watch);
    document.removeEventListener('visibilitychange', shown);
    window.removeEventListener('online', reconnect);
  };
}
