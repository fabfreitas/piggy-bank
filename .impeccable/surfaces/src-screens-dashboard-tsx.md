---
version: 1
slug: "src-screens-dashboard-tsx"
primary_target: "src/screens/Dashboard.tsx"
related_targets: ["src/components/Shell.tsx"]
---

# Visão geral (overview, route `/`)

Mode: Operate. Build path: code-led. Brief approved by the user on 2026-11-27.

## Job and audience

People in a household, on phone and computer alike. They open the screen to follow the progress of every
goal, and to add what is still missing. Success: how each goal is doing is clear on opening.

## Order on screen

| Position | Computer | Phone |
|---|---|---|
| 1 | Title and quick actions (space picker in the top bar) | Title and space picker |
| 2 | Available, set aside, global balance | The same three, compact |
| 3 | Goals in a grid | Goals as a list, one per row, visible on the first screen |
| 4 | Where the money is, and the gap to the global balance | The same, last |

On phones the quick actions stay behind the + button in the bottom bar.

## Goals

- All active goals, grouped as "Da casa" and "Só você". Ordered by priority, then nearest date.
- Each shows a progress ring, saved amount, target, date and pace. When this month's amount is missing, it
  says how much and offers adding it.
- Completed goals go last, compact. Archived ones are not shown.

## States

No global balance; no goals; no target or no date; new, behind, overdue and completed goals; negative
available balance; other currencies; others' private money inside "set aside"; read-only and support views;
no access to sources; more than 20 goals; long names; loading.

## Boundaries

- Recent activity and the allocation donut leave this screen. The monthly plan notice is one line.
- Menu, top bar, buttons, cards, colours and type change for the whole app. Other screens keep their layout.
- Financial rules, permissions, server and other screens' functions do not change.
- Avoid: too much information, and any doubt about what is private.
- WCAG 2.1 AA, Brazilian Portuguese, euros, light theme only.

## Direction contract

THESIS: The overview answers "how is each goal doing" before any balance detail; balances are a compact
strip and money sources come last. It refuses a screen that opens on four large totals and a donut.

OWN-WORLD: The category standard: white cards on a cool light grey, one blue for actions and progress,
violet reserved for what is private, green and amber only for pace. System sans, tabular figures, 16px card
radius, thin borders, side menu on computers and bottom bar on phones. Finish measured against Revolut,
without its brand, colours or assets.

STORY: The visitor sees what is free, set aside and in total, reads every goal's progress and pace, spots
what this month still lacks, and adds it in one step.

FIRST VIEWPORT: Computer: side menu; title with "Adicionar dinheiro" as the primary action beside it; a
one-line plan notice; a three-part balance strip; the goal grid starting above the fold. Phone: title,
notice, compact balance strip, then goal rows with a ring on the left.

FORM: category standard, chosen by the user over the dealt directions. seed:132c425b2c0a7c5e

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
