# Piggy Bank

Savings goals for one person or a household: the global balance, what is allocated to piggy banks, what is
still available, and where the money is actually kept.

The interface and its messages are in Brazilian Portuguese. Amounts are in euros by default.

## Run it

Needs Node 24 or newer (built and tested on Node 26). The server uses Node's own SQLite.

```bash
npm install
```

Optional demo data (only on an empty database):

```bash
npm run seed
```

Development, at http://127.0.0.1:5173:

```bash
npm run dev
```

Built app, at http://127.0.0.1:8787:

```bash
npm run build && npm start
```

Checks:

```bash
npm run typecheck && npm test
```

Without demo data, the first visit asks you to create the first administrator.

### Docker, on the home network

Whoever visits first creates the administrator, so start it for this computer only:

```bash
PIGGY_BIND=127.0.0.1 docker compose up -d --build
```

Create the administrator at http://127.0.0.1:8787, then open it to the home network:

```bash
docker compose up -d
```

Other devices use `http://<this computer's name or IP>:8787`. This is plain HTTP, so passwords cross the
network unencrypted: use it only on a network you trust, and never forward the port on the router. Leave
`SECURE_COOKIE` unset, or signing in fails.

The container comes back by itself whenever Docker is running; to have that after a restart, turn on
**Start Docker Desktop when you sign in** in Docker Desktop's settings. `PIGGY_TZ` sets the time zone
(default `Europe/Lisbon`). After changing the code, run `docker compose up -d --build`.

The database is in the Docker volume `piggy-bank_data`, apart from the `data` folder used by `npm`.
`docker compose down` keeps it; `docker compose down -v` erases it. To back it up:

```bash
docker compose stop && docker compose cp app:/app/data ~/piggy-bank-backup-$(date +%F); docker compose start
```

### Upgrading

The first start on a database from the earlier English version adds the monthly plan column, switches number
formats to Portuguese and renames personal spaces to "Pessoal". A copy of the database is saved beside it
first, as `piggy-bank.db.antes-da-versao-1.bak`. Names, notes and history already recorded stay as they
were written.

### Demo accounts

`npm run seed` makes up four logins and one password, and saves them in `data/contas-demonstracao.txt`:
a household owner (who also has a personal space), a member, a read-only viewer and an administrator.
Never seed a real installation.

To start over, stop the server, delete the `data` folder and seed again.

## Keeping secrets out of Git

No user account, email address or password belongs in the repository. The database, the demo logins and
local environment files are ignored by `.gitignore`; tests make up their own credentials while running.

## Layout

| Path | Holds |
| --- | --- |
| `shared/` | Money, goal, plan, balance history and permission rules, used by server and browser |
| `server/ledger.ts` | Balance calculations and the one way of writing to the ledger |
| `server/commands.ts` | Every change a user can make, with its checks |
| `server/access.ts`, `server/snapshot.ts` | Who may see and do what |
| `server/admin.ts` | Administration |
| `server/live.ts` | Telling open browsers that something changed |
| `src/` | React interface; `src/lib/live.ts` listens for changes |
| `tests/` | Money, financial rules, access control, web server and live update tests |

## Financial rules

- Amounts are integers in minor units (cents). Typed text is parsed without floating point.
- Balances are never stored as editable fields. They are derived from an append-only ledger; the database
  refuses to update or delete ledger and audit rows.
- Available = global balance − allocated. Transfers leave the allocated total unchanged.
- An allocation above the available balance is refused. Someone allowed to update the global balance may
  confirm the exact shortfall with a reason, which records both changes together.
- A global balance lower than the allocated total needs a confirmation and a reason. It then shows as a
  warning everywhere, and nothing more can be allocated until the gap is closed.
- Financial sources never change the global balance. Other currencies are totalled apart; there is no
  exchange-rate conversion.
- Archiving a piggy bank first returns its money to the available balance, as a ledger entry.
- Adding and removing money take the date it happened, today unless another is chosen. It cannot be in the
  future; there is no limit on how far back it goes, even before the piggy bank was created here. The
  available balance is checked as it stands today, not as it was on that date, so the history may show more
  allocated than the global balance of the time. A raise of the global balance confirmed along the way is
  dated today.
- A removal is refused if, on its date or any later one, it would leave the piggy bank below zero.
- Balance charts, reports and the last seven days count money on its date. The list of transactions stays
  in the order of recording, and the resulting balance in its CSV is the one at the moment of recording.
- **Spend** records money that has been paid out: the piggy bank and the global balance fall by the same
  amount in one step, so the available balance does not move. It needs a reason, access to the piggy bank
  and permission to update the global balance. It does not change any source.
- A repeated submission of the same form is applied once.

## Goals

- Progress is the money in a piggy bank plus what was spent on the goal. Spending marked "to be saved
  again" (preselected for emergency funds) takes progress down.
- A goal is completed when progress reaches the target, or when someone says so while spending. The
  second kind can be reopened.
- Pace needs a target and a date. The monthly amount needed is what is missing divided by the calendar
  months left. "On track" means the average monthly change over the last 90 days (or the piggy bank's
  age, if shorter) is at least that. Past the date it is "Behind". Piggy banks under 30 days old are not judged.
  The age counts from the creation, or from the first money movement if that is dated earlier.

## Monthly plan

- A piggy bank may have a monthly amount. What is missing this month is that amount less what was added in
  the calendar month (additions and transfers in, less removals and transfers out), never more than the target lacks.
- People who may add money get an in-app reminder. There is no email or push notification.
- The suggested distribution fills higher priorities first, then nearer target dates, up to the available
  balance. Nothing moves until it is confirmed, and a confirmed distribution is applied whole or not at all.

## Everyday use

- The look is light or dark as the system is, or as chosen in the account menu or under
  **Configurações › Aparência**. The choice is kept in the
  browser.
- List filters are remembered in the browser tab for each space and cleared on sign-out.
- **Duplicar** copies a piggy bank's details for its next cycle, a year on, without money or history.
- Changing screens is animated with the browser's View Transitions, with a plain fade where those are missing
  and no animation when the system asks for reduced motion (`src/lib/transition.ts`, `src/styles/motion.css`).

## Live updates

A change appears in the other open browsers within a few seconds, without reloading: money, balances, piggy
banks, sources, members, permissions and settings, whether made by a member or in the administration. Changes
of the day or an expiry show up within about 20 seconds.

- The server tells the browser over Server-Sent Events (`GET /api/events`) only that something changed. The
  browser then asks for its data through the usual requests. Someone is told only when what they can see
  differs, so activity private to others is not announced. (An administrator's view includes system totals
  and the audit log, so most activity changes it.)
- Signing out, a deactivated account, a password change on another device and an expired login end the
  connection, and the sign-in screen appears.
- After a network drop, a server restart or the computer sleeping, the browser connects again by itself and
  reads what changed.
- Only a visible tab stays connected, because browsers allow about six connections to one server over plain
  HTTP. A hidden tab catches up when it is shown. Six or more visible windows of one browser would still use
  them all up.
- Open forms keep what was typed, and lists keep their filters. In forms that edit something recorded,
  untouched fields show the new values. A confirmation tied to an amount is asked again if the amount
  changes. A monthly distribution already edited is kept, with a button to take the new suggestion.
- A space opened for support updates while it stays open. It is logged as one visit each time it is opened;
  the updates of that screen are not logged again. Leaving it and opening it again, or reloading the page, is
  a new visit. A screen still open when the server restarts is logged once more. It closes when the permission
  ends.
- A reverse proxy in front of the app must pass `text/event-stream` responses on without buffering them.

## Access

- Permissions are enforced on the server. Private items are not sent to other people's browsers.
- A personal piggy bank is visible to its owner only. In a household, others see the combined amount of
  private allocations (needed for a correct available balance), never names or history. With only one
  private piggy bank, that total equals its amount. Spending from a private piggy bank shows to others as
  a lower global balance, without its name or reason.
- Space roles: owner, member, viewer, with per-member permissions. Shared piggy banks have their own
  member list (view, add and remove money, manage).
- A personal piggy bank can be shared by its owner. Only its creator can make it personal again, with
  permission for personal piggy banks and after confirming, and only while nobody else has moved money in or
  out of it. The others then lose the piggy bank and its history, and see its money in the private total;
  transfers with their piggy banks stay, naming the other side as a private one. What they saw before stays
  known to them. Sharing it again starts with a new member list.
- Administrators manage accounts, permissions, shared piggy bank access and system settings. They see no
  amounts and cannot give themselves access. A space owner can open read access for 1, 7 or 30 days;
  each visit is logged (see **Live updates** for what counts as one).
- Passwords are hashed with scrypt; sessions use an HttpOnly, SameSite=Strict cookie.

## Not included

- Self sign-up, password reset and email. An administrator sets a first password, so they know it until
  the person changes it.
- Bank, exchange or market-price connections. Balances are entered by hand.
- A way to release money held in a deactivated person's personal piggy banks; reactivate the account.
- Pagination of the ledger on the server: a space's whole history is loaded at once.
- Hosting. Before exposing it beyond your own machine, serve it over HTTPS with `SECURE_COOKIE=true`,
  complete the first-run setup before it is reachable, and back up the `data` folder.

Settings: `PORT`, `HOST`, `PIGGY_DB` (database file path), `SECURE_COOKIE`. `npm run dev` expects port 8787.
