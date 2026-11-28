# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The owner of the installation and the people in their household. Each can keep personal goals and share
others in a household space. Roles in a space are owner, member and viewer; a separate administrator role
manages accounts and settings without seeing amounts.

Phone and computer matter equally. Neither is the secondary layout.

## Product Purpose

Savings goals for a household. The most important thing a person does on opening it is **follow their
goals**: how far each piggy bank has got, whether it is on pace, and what it still needs this month.

The balance figures support that: where the money is actually kept, what is allocated to piggy banks, and
what is still available, which is the first less the second. There is no total typed in by hand.

## Positioning

- **A household with privacy.** Goals can be shared, while personal ones stay visible only to their owner.
  Others see just the combined amount allocated to private piggy banks, and just the combined balance of the
  sources they may not see, so the available balance stays right.
- **Goals with pace.** Beyond progress, a goal with a target and a date shows the monthly amount needed and
  whether it is on track, and a monthly plan suggests how to distribute the available balance.

## Operating Context

- Amounts are typed in by hand. There is no connection to banks, exchanges or market prices.
- Every change to money goes into a ledger. Balances are derived from it. A money movement of a piggy bank
  can be edited or deleted by whoever recorded it or manages the piggy bank, and the history says who did.
- Runs on the owner's machine, with the server's own SQLite database. Hosting is undecided.
- Reminders are in the app only. There is no email or push notification.

## Capabilities and Constraints

All current functions and financial rules stay. `README.md` is the reference for them.

- Screens: overview, own and shared piggy banks with a detail page, monthly plan, financial sources,
  transactions, reports, settings, administration, and sign-in with first-run setup.
- Actions: add, remove, transfer, spend, distribute the month's plan, archive,
  reopen and duplicate piggy banks, manage and update sources, spaces, members and accounts, and open time-limited
  read access to an administrator.
- Interface text and server messages are in Brazilian Portuguese. Euros are the default currency; other
  currencies are totalled apart, without conversion.
- React and Vite in the browser, Node 24 or newer on the server.
- Permissions are enforced on the server. Private items are not sent to other people's browsers.
- No account, email address or password is committed to the repository, demo and test ones included.

Open: the original specification arrived cut off in its section 7, so later requirements are unknown.

## Brand Commitments

- The name is **Piggy Bank**. It is the only identity element that must survive a redesign.
- The current icon, the in-app vocabulary and the menu structure may change.
- Visual direction, chosen on 2026-11-27 over the alternatives offered: the category standard, played
  straight. Familiar finance-app conventions, without irony or added quirks.
- Quality bar: the level of finish of Revolut. It is a reference for craft only; its brand, colours and
  assets are not to be copied.

## Evidence on Hand

- Demonstration data from `npm run seed` (`server/seed.ts`), for an empty database only.
- Current icon at `public/favicon.svg`.
- No testimonials, customers, usage figures or press exist, and none may be invented.

## Product Principles

1. Goals come first: progress, pace and the next step are easier to reach than any total.
2. Every amount can be trusted. It comes from the ledger, and a gap or an over-allocation is shown plainly.
3. Sharing never exposes what is personal, and the interface says what others can see.
4. Nothing moves money without a person confirming it.
5. Phone and computer both do the whole job.

## Accessibility & Inclusion

WCAG 2.1 AA: contrast, keyboard operation, screen reader support, and reduced motion when the system asks
for it. No specific individual needs were reported beyond the standard.
