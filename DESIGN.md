---
name: Piggy Bank
description: Savings goals for a household, in the familiar form of a finance app
colors:
  primary: "#2563eb"
  primary-hover: "#1d4ed8"
  primary-soft: "#eaf1fe"
  on-primary: "#ffffff"
  private: "#6d28d9"
  private-soft: "#f4f0ff"
  ground: "#f3f4f6"
  surface: "#eceef2"
  card: "#ffffff"
  ink: "#111827"
  muted: "#4b5565"
  line: "#e2e5eb"
  line-strong: "#c9ced8"
  line-control: "#868e9f"
  critical: "#b42318"
  critical-hover: "#912018"
  critical-soft: "#fee9e7"
  warning: "#854a0e"
  warning-soft: "#fdf0cd"
  good: "#146c36"
  good-soft: "#def7e7"
  data-available: "#c2680a"
  data-global: "#111827"
  selection: "#c8dafd"
typography:
  headline:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "clamp(26px, 0.8vw + 22px, 32px)"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.025em"
  title:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "18px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.015em"
  figure:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "clamp(22px, 1vw + 16px, 30px)"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.025em"
    fontFeature: "tnum"
  body:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.4
  control:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.2
  caption:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.4
  amount:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  amount-compact:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    lineHeight: 1.2
    fontFeature: "tnum"
rounded:
  sm: "10px"
  md: "12px"
  lg: "16px"
  pill: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "24px"
  "6": "32px"
  "7": "48px"
  "8": "64px"
components:
  button:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "0 24px"
    height: "44px"
  button-hover:
    backgroundColor: "{colors.surface}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
    padding: "0 24px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-danger:
    backgroundColor: "{colors.critical}"
    textColor: "{colors.on-primary}"
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
    height: "44px"
  card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.lg}"
    padding: "24px"
  badge-good:
    backgroundColor: "{colors.good-soft}"
    textColor: "{colors.good}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  badge-warning:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.warning}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  nav-item-current:
    backgroundColor: "{colors.primary-soft}"
    textColor: "{colors.primary-hover}"
    rounded: "{rounded.sm}"
    height: "44px"
---

# Design System: Piggy Bank

## Overview

**Creative North Star: "The familiar finance app, done carefully"**

The category standard, played straight: white cards on a cool light grey, one blue for actions and
progress, and conventions people already know. Revolut sets the level of finish. Its brand, colours and
assets are not used. Light theme only.

Goals lead. Balances are compact and supporting. Colour appears where it means something.

**Key Characteristics:**
- Flat white cards with a thin border, on a grey ground
- One action colour; violet only for what is private
- Amounts in tabular figures, large and bold
- Side menu on computers, bottom bar on phones, the same job on both

## Colors

A neutral interface with one blue and a small set of meaningful states.

### Primary
- **Action blue** (`primary`): primary buttons, links, the current menu item, goal rings, the allocated data
  series and the free balance (in its darker hover tone).

### Secondary
- **Private violet** (`private`): the "Só você" heading, the dashed edge and icon of a private goal.

### Neutral
- **Cool ground** (`ground`), **well** (`surface`) and **white** (`card`): page, tracks and hovers, containers.
- **Ink** (`ink`) and **slate** (`muted`): text and secondary text.
- **Hairline** (`line`), **button edge** (`line-strong`), **field edge** (`line-control`, 3:1 on white).

### State and data
- **Good**, **warning** and **critical**, each as dark text on its own soft tint.
- **Amber** (`data-available`) and **ink** (`data-global`) complete the chart series beside the blue.

### Named Rules
**The Private Violet Rule.** Violet marks privacy and nothing else, and never alone: it comes with the words
"Só você" or a dashed edge.

**The Action Tint Rule.** Inside a list of goals, only what asks for action is tinted.

## Typography

**Display and body:** the system sans (`system-ui` stack). No web fonts are loaded.

**Character:** Plain and native. Hierarchy comes from size and weight.

### Hierarchy
- **Headline** (700): the screen title.
- **Title** (700, 18px): section headings. Groups and card names use 15px to 16px.
- **Heading order**: a goal's name sits one level under the heading above it.
- **Figure** (700, tabular): balances. Goal amounts are 24px, 20px on phones.
- **Body** (400, 16px, 1.5).
- **Label** (600, 14px): field labels and balance names. Secondary text is 14px at 400; badges are 13px.

### Named Rules
**The Steady Figures Rule.** Any amount that is compared or updated uses tabular numerals.

## Layout

A 256px fixed side menu, a 72px top bar and a content column of at most 1200px, spaced on a 4/8 scale.

The overview runs in one column: title and actions, a one-line notice, a strip of three balances, goals,
then money sources. Goals form a grid with a minimum card width of 232px. From 960px to 1279px, and below
640px, each goal becomes a short row with its ring on the left, at least 300px wide, and the header actions
stay on one line.

Below 960px the side menu gives way to a bottom bar with a central add button, and header actions move
behind it; only the step that unblocks an empty space stays in view. Below 720px tables become one block per
row. Below 640px the free amount leads the balance strip, the other two share the line under it, and the space
picker shows the name alone, beside the mark. At 359px and below, secondary notes, source icons and the account menu give up their
room; the account stays under "Mais".

## Elevation & Depth

Flat. Depth comes from white on grey and thin borders. Shadows are soft, offset and tied to state or to
something that floats.

### Shadow Vocabulary
- **Float** (`0 12px 32px -12px rgb(17 24 39 / .28)`): menus and popovers.
- **Card hover** (`0 10px 24px -18px rgb(17 24 39 / .35)`): a goal card under the pointer.

## Shapes

Gently rounded: 10px for controls, 12px for tinted strips and icon tiles, 16px for cards and dialogs, full
pills for badges and progress bars. Borders are 1px and go all the way round. A private goal has a 1.5px
dashed border.

## Components

### Buttons
An action that cannot run is left out of the overview header and the bottom bar; the quick-action dialog lists
it with its reason. At least 44px tall, 600 weight, 10px radius. Primary is solid blue; the others are white with an edge.
Hover darkens the fill, press scales to 0.98, disabled fades to 55%. The small size is 36px on computers
and 44px on phones.

### Cards / Containers
White, 1px hairline, 16px radius, 24px padding (16px on phones). No card inside a card.

### Inputs / Fields
44px, 16px text, field edge, 2px blue focus outline with 2px offset. Errors turn the edge critical and name
the problem below.

### Navigation
Icon and label. The current item sits on a soft blue highlight that travels between screens and stays
still when reduced motion is requested.

### Badges
Pill, 13px, 600. State badges carry an icon and words, never colour alone.

### Goal card
The signature. Icon and name, a progress ring with its percentage, the amount, the target, date and pace
("No ritmo" or "Atrasado"). The foot holds one monthly figure, never two: a tinted strip with what this month
lacks and the way to add it, or else the monthly amount needed, directly under the figures. Members show on
every shared goal, at the bottom. Where the person cannot add, the missing amount is plain text. In the short
row the strip's button is the plus alone and "Precisa de" takes its own line above the monthly amount. The tall
card has a 104px ring and 16px by 24px padding.
The whole card opens the goal. Without a target, the goal's icon takes the ring's place and is not repeated
beside the name; on a private goal it is violet. The ring fills in blue, turns green when complete, and
sweeps to a new value in 0.7s.

### Balance strip
One bordered block divided into free, set aside and global balance. A negative free amount turns its cell
critical.

## Do's and Don'ts

### Do:
- **Do** keep blue for actions and progress, and violet for what is private.
- **Do** say in words what others can see wherever private and shared goals meet.
- **Do** pair every state colour with an icon or text.
- **Do** keep touch targets at 44px on phones.

### Don't:
- **Don't** add celebration, mascots or decoration around the numbers.
- **Don't** crowd a screen: the user rejected too much information.
- **Don't** copy Revolut's brand, colours or assets.
- **Don't** use a coloured bar down one side of a card.
