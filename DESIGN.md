---
name: Piggy Bank
description: Savings goals for a household, as frosted glass over a wallpaper of teal ribbons and orange
colors:
  ground: "#c2cdcd"
  solid: "#ffffff"
  pill: "#ffffff"
  on-pill: "#12181c"
  ink: "#12181c"
  muted: "#48545b"
  surface: "rgb(18 40 50 / .07)"
  card: "rgb(255 255 255 / .9)"
  card-edge: "rgb(255 255 255 / .95)"
  line: "rgb(18 40 50 / .12)"
  line-strong: "rgb(18 40 50 / .22)"
  line-control: "#7a878e"
  accent: "#0a6580"
  accent-hover: "#075064"
  accent-soft: "#dcf0f5"
  on-accent: "#ffffff"
  glass: "rgb(2 52 70 / .24)"
  glass-hover: "rgb(2 52 70 / .4)"
  glass-edge: "rgb(255 255 255 / .46)"
  on-glass: "#ffffff"
  private: "#6425c9"
  private-soft: "#efe8ff"
  critical: "#a81f27"
  critical-hover: "#8c161d"
  critical-soft: "#fde7e8"
  warning: "#7d4a00"
  warning-soft: "#fdeec7"
  good: "#1d6638"
  good-soft: "#dff4e6"
  signal-red: "#c9252f"
  data-in: "#2b6a43"
  data-out: "#d23039"
  data-allocated: "#0a6580"
  data-available: "#b96108"
  data-sources: "#12181c"
  data-fourth: "#b97400"
  tick: "rgb(18 40 50 / .17)"
  sky-shade: "rgb(2 46 64 / .3)"
  sky-teal: "#2f9db9"
  disc-orange: "#f9930c"
  dark-ground: "#0a1114"
  dark-solid: "#17252b"
  dark-pill: "#e8f5f8"
  dark-on-pill: "#0b171b"
  dark-ink: "#edf6f8"
  dark-muted: "#a9bec6"
  dark-surface: "rgb(255 255 255 / .08)"
  dark-card: "rgb(19 31 37 / .86)"
  dark-card-edge: "rgb(255 255 255 / .12)"
  dark-line: "rgb(255 255 255 / .11)"
  dark-line-strong: "rgb(255 255 255 / .22)"
  dark-line-control: "#6d858f"
  dark-accent: "#74d5ec"
  dark-accent-hover: "#9be3f4"
  dark-accent-soft: "#123540"
  dark-on-accent: "#04222b"
  dark-glass: "rgb(0 22 30 / .34)"
  dark-glass-hover: "rgb(0 22 30 / .55)"
  dark-glass-edge: "rgb(255 255 255 / .22)"
  dark-private: "#c6abff"
  dark-private-soft: "#281d46"
  dark-critical: "#ff9ea2"
  dark-critical-hover: "#ffbabd"
  dark-critical-soft: "#43191e"
  dark-warning: "#f4c463"
  dark-warning-soft: "#3a2a0a"
  dark-good: "#86e0a4"
  dark-good-soft: "#11351f"
  dark-data-in: "#6cc98c"
  dark-data-out: "#ff7a81"
  dark-data-allocated: "#74d5ec"
  dark-data-available: "#f0a04a"
  dark-data-sources: "#edf6f8"
  dark-data-fourth: "#eeb04a"
  dark-tick: "rgb(255 255 255 / .18)"
  dark-sky-shade: "rgb(0 14 20 / .18)"
typography:
  display:
    fontFamily: "'Urbanist Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "clamp(36px, 2.6vw + 22px, 58px)"
    fontWeight: 400
    lineHeight: 1.05
    letterSpacing: "-0.015em"
  amount-hero:
    fontFamily: "'Urbanist Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "clamp(32px, 1.4vw + 22px, 46px)"
    fontWeight: 500
    lineHeight: 1.1
    fontFeature: "tnum"
  amount:
    fontFamily: "'Urbanist Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "30px"
    fontWeight: 500
    lineHeight: 1.15
    fontFeature: "tnum"
  headline:
    fontFamily: "'Urbanist Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  title:
    fontFamily: "'Urbanist Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: "'Urbanist Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  control:
    fontFamily: "'Urbanist Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.2
  label:
    fontFamily: "'Urbanist Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 600
  caption:
    fontFamily: "'Urbanist Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 600
rounded:
  sm: "14px"
  md: "18px"
  inset: "22px"
  lg: "24px"
  dialog: "28px"
  tray: "30px"
  floating: "32px"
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
    typography: "{typography.control}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "44px"
  button-hover:
    backgroundColor: "{colors.accent-soft}"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-on-sky:
    backgroundColor: "{colors.glass-hover}"
    textColor: "{colors.on-glass}"
    rounded: "{rounded.pill}"
    height: "44px"
  button-on-sky-primary:
    backgroundColor: "{colors.pill}"
    textColor: "{colors.on-pill}"
    rounded: "{rounded.pill}"
    height: "44px"
  orb:
    backgroundColor: "{colors.glass}"
    textColor: "{colors.on-glass}"
    rounded: "{rounded.pill}"
    size: "44px"
  nav-item-current:
    backgroundColor: "{colors.pill}"
    textColor: "{colors.on-pill}"
    rounded: "{rounded.pill}"
    padding: "0 24px"
    height: "44px"
  tray:
    backgroundColor: "{colors.glass}"
    textColor: "{colors.on-glass}"
    rounded: "{rounded.tray}"
    padding: "10px"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "24px"
  input:
    backgroundColor: "{colors.solid}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
    height: "44px"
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
  goal-due:
    backgroundColor: "{colors.warning-soft}"
    textColor: "{colors.warning}"
    rounded: "{rounded.pill}"
    padding: "4px 12px 4px 16px"
    height: "40px"
  theme-toggle:
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    size: "30px"
  theme-toggle-selected:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
---

# Design System: Piggy Bank

## Overview

**Creative North Star: "Frosted glass over the wallpaper"**

A wallpaper of teal glass ribbons and an orange disc fills the top of each screen. Two materials sit on it:
clear, slightly tinted glass for what belongs to the wallpaper (menu, filters, the tray around the free
amount), and nearly white frosted cards for what is read. Everything pressed is a pill or a circle.

Figures are large, thin and tabular, and data is drawn in marks: rows of ticks, fields of dots, a ruler.
Light and dark share the same structure. The look follows a reference the user chose, the Payrix web finance
dashboard by RonDesignLab, for composition and style only.

Goals lead. Balances support them. Colour on a card means something.

**Key Characteristics:**
- Wallpaper behind, clear glass on it, white frosted cards for content
- Pills and circles for controls; the current choice is a solid pale pill
- One typeface, Urbanist, with large light-weight figures
- Ticks, dots and a ruler in place of rings and filled bars
- Menu across the top on computers, a floating bar at the bottom on phones
- Light and dark, following the system or the person's choice

## Colors

A cool teal world with one orange note in the wallpaper, and a small set of meaningful colours on the cards.
Each token has a `dark-` counterpart; names below are the light ones.

### Primary
- **Deep teal** (`accent`): primary buttons on cards, links, focus rings, avatars, the allocated series and
  the bottom bar's add button. Pale cyan in dark.

### Secondary
- **Private violet** (`private`): the "Só você" label, the dashed edge and icon of a private goal, and private
  money in the category field.

### Tertiary
- **Wallpaper teal** (`sky-teal`) and **disc orange** (`disc-orange`): the scene and the app icon. The orange
  is not an interface colour.

### Neutral
- **Cool grey** (`ground`): the page below the wallpaper.
- **Frost** (`card`, `card-edge`) and **solid** (`solid`): cards, and opaque fields, menus and sticky bars.
- **Ink** (`ink`) and **slate** (`muted`): text and secondary text.
- **Clear glass** (`glass`, `glass-hover`, `glass-edge`, `on-glass`): tinted dark so that white holds. `sky-shade`
  darkens the wallpaper on the side of the titles.
- **Pale pill** (`pill`, `on-pill`): the current menu item, the chosen segment, round actions.
- **Hairline** (`line`), **edge** (`line-strong`), **field edge** (`line-control`) and **well** (`surface`).

### State and data
- **Good**, **warning** and **critical**, each as dark text on its own soft tint.
- **Signal red** (`signal-red`): today in the week strip and the notification count.
- **In green** (`data-in`) and **out red** (`data-out`) for movements and ticks; teal, amber and ink for the
  chart series; `data-fourth` for a fourth category.

### Named Rules
**The Private Violet Rule.** Violet marks privacy and nothing else, and never alone: it comes with the words
"Só você" or "Pessoal", or a dashed edge beside them.

**The Action Tint Rule.** Inside a list of goals, only what asks for action is tinted.

**The Two Glasses Rule.** Clear glass holds white text and sits on the wallpaper. Frosted white (dark smoke in
the dark theme) holds ink and anything that has to be read. Long text never goes on clear glass.

## Typography

**Display and body:** Urbanist Variable, self-hosted from `@fontsource-variable/urbanist`, falling back to the
system sans.

**Character:** Geometric and light. Size carries the hierarchy more than weight does.

### Hierarchy
- **Display** (400): the screen title, on the wallpaper in white. 34px on the phone overview.
- **Hero amount** (500, tabular): the free amount. 34px on phones.
- **Amount** (500, tabular): the figure that leads a card; 34px for the sources total, 26px on phones. The
  figure on a detail screen runs from 34px to 48px.
- **Headline** (600, 18px) and **Title** (600, 16px): section and card names.
- **Body** (400, 16px, 1.5).
- **Control** (600, 15px), **Label** (600, 14px) and **Caption** (600, 13px).

### Named Rules
**The Steady Figures Rule.** Any amount that is compared or updated uses tabular numerals.

## Layout

A content column of at most 1440px, spaced on a 4/8 scale, under a 92px top bar. The bar has the mark at the
left, the menu centred and plan, settings, hide values, notifications, space and account at the right. It scrolls
with the page and gains a dark teal body once the wallpaper is left behind (where scroll-driven animation exists
and motion is allowed). The hide values button shows an open eye while amounts are in sight and a closed one
while they are written as asterisks.

The overview is a four-column grid: title and free-amount tray in the first column, the goal filter centred,
the week and latest movements in the fourth, then goals and charts in three columns beside a tall sources
total card. Goals form a grid with a minimum card width of 290px, and the chart cards continue it. A bar
with shortcuts and search floats at the foot.

Each day in the week strip is a button. The chosen one sits on the pale pill, and the movements card under the
strip lists that day's movements, or says there are none, until it is closed or the day is chosen again.

Other screens put the title and its actions on a 360px band of wallpaper, then cards.

Below 1280px the overview has three columns and the logo drops its name. Below 960px it becomes one column, the
top menu gives way to a floating bottom bar with a central add button, the search bar is hidden and the plan
reminder appears above the goals. Below 720px tables become one block per row. Below 640px the round actions
under the free amount are left to the add button, except the one that adds the first source, and goals
start on the first screen. In the bottom bar the add button keeps its width and the links share the rest;
at 389px and below the highlight is less round, so the longest label fits. At 359px and below the account menu
gives up its room; it stays under "Mais", and the bar sits closer to the screen edges.

## Elevation & Depth

Layered. Depth comes from the wallpaper showing through blur, then from soft, offset shadows tinted deep teal.

### Shadow Vocabulary
- **Lift** (`inset 0 1px 0 rgb(255 255 255 / .7), 0 18px 40px -28px rgb(4 40 54 / .55)`): cards at rest.
- **Float** (`0 20px 44px -18px rgb(4 30 42 / .45)`): menus, dialogs, toasts and the floating bars.
- **Tray** (`inset 0 1px 0 rgb(255 255 255 / .3), 0 22px 40px -30px rgb(2 30 42 / .7)`): the clear tray.
- **Frost** (`blur(28px) saturate(1.5)`): behind frosted cards. Clear glass uses `blur(12px)` to `blur(14px)`.

The dark theme keeps the roles with a fainter top light and black shadows.

### Named Rules
**The Own Layer Rule.** Every frosted pane stacks on its own. A menu that opens from inside one lifts that
whole block above its neighbours, and menus are opaque.

## Shapes

Round. Controls are full pills or circles. Fields, small tiles and alerts have 14px corners, rows in dialogs
18px, cards set inside glass 22px, cards 24px, dialogs 28px, the tray 30px, floating bars and the sign-in card
32px. Edges are 1px and go all the way round. A private goal has a 1.5px dashed edge.

## Components

### Buttons
At least 44px tall, 600 weight, pill. On a card the primary is solid teal and the others frosted with an edge.
On the wallpaper the primary is the pale pill and the others tinted glass. Hover tints, press scales to 0.98,
disabled fades to 55%. The small size is 36px on computers and 44px on phones.

### Round actions
A 44px pale circle with its name under it in white, on the tray. An **orb** is a 44px glass circle with an
icon, and always has an accessible name and a tooltip. An action that cannot run is left out.

### Cards / Containers
Frosted white, 1px pale edge, Lift shadow, 24px radius. Panels have 24px padding (16px on phones); overview
cards 16px by 24px. The clear tray is the one container that holds cards. A card that opens another screen shows an arrow at its top right.

### Inputs / Fields
44px, 16px text, opaque, field edge, 14px radius (pills among filters), 2px teal focus outline with 2px
offset. Errors turn the edge critical and name the problem below.

### Navigation
On computers, icon circles; the current screen opens into a pale pill with its name, and the others keep
theirs for screen readers and tooltips. On phones, icon and label in a floating bar. The pale highlight
travels between screens and stays still when reduced motion is requested. Screens replace one another in a
crossfade: what both share never dims.

### Segmented control
A pill track with a pale pill for the choice, which slides to the one pressed. On the wallpaper the track
is clear glass.

### Theme toggle
In the account menu: three 30px circles with icons alone (system, light, dark), quieter than the menu items,
the chosen one on a faint circle with an edge. Below 960px each keeps a 44px touch target. In Settings the
same choice is full width with names.

### Menus and dialogs
Opaque or nearly so, large radius, Float shadow. Below 960px the menus of the top bar span the width; on phones
dialogs rise from the bottom.

### Badges
Pill, 13px, 600. State badges carry an icon and words, never colour alone. Inside a goal card they lose their
fill and keep icon and words.

### Goal card
Icon and name with the add and open marks, the amount with its target, the state at the right, a row of ticks,
the date and, on shared goals, the members. The foot holds one monthly line: what this month lacks, as a tinted
pill that adds it, or else the monthly amount needed. The whole card opens the goal and rises 3px under the
pointer. A goal without a target says so over a short faint rule.

### Ticks, dots and ruler
**Ticks:** 40 thin marks; the filled ones green, the last one taller under its percentage; red when the amount
set aside passes the sources total. Table progress uses the same texture. **Dots:** one field of dots per
category, width by share, with percentage and legend. **Ruler:** short rules down the sources total card with
one red mark for the amount set aside against it. Each has its figure in text for screen readers or beside it.

### Overview bar
Shortcut pills over a search field with round buttons. It finds goals, sources and screens. It is a search,
not an assistant.

### App icon
A frosted glass piggy bank with teal slot and eye on a glossy orange tile.

## Do's and Don'ts

### Do:
- **Do** keep violet for what is private, and red, green and amber for state and data.
- **Do** say in words what others can see wherever private and shared goals meet.
- **Do** pair every state colour with an icon or text.
- **Do** keep touch targets at 44px on phones.
- **Do** keep white text over the darker parts of the wallpaper or on a stronger tint, at 4.5:1 for small text.
- **Do** give icon-only controls a name and a tooltip.
- **Do** check both themes.

### Don't:
- **Don't** add celebration or mascots around the numbers.
- **Don't** crowd a screen: the user rejected too much information.
- **Don't** copy the reference's brand, wallpaper render or other assets; the wallpaper here is drawn by
  `scripts/wallpaper.mjs`.
- **Don't** draw a control that suggests an ability the product lacks, such as an assistant.
- **Don't** use a coloured bar down one side of a card.
- **Don't** put a see-through menu over cards.
