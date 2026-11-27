---
version: 1
slug: "src-screens-dashboard-tsx"
primary_target: "src/screens/Dashboard.tsx"
related_targets: ["src/components/Shell.tsx"]
---

# Visão geral (overview, route `/`) — glass redesign

Mode: Operate. Build path: code-led. Built on the branch `experimental/glass-redesign`; replaces the direction
approved earlier the same day. `DESIGN.md` describes the resulting system.

## Pinned by the user (2026-11-27)

"Quero igual esse aqui" and "deve ficar exatamente como está na imagem": the Payrix web finance dashboard by
RonDesignLab, as shown at liquidglassdesign.com/gallery/payrix-saas-web-finance-dashboard (full-window image of
the carousel). Answered earlier the same day: whole app, light and dark following the system. Later that day: a theme choice in Settings
(system, light, dark) and a glass app icon.

Composition and style come from the reference. Its brand, wallpaper render and other assets are not copied; the
mock browser bar around it is not part of the app.

## Mapping onto the product

| Reference | Piggy Bank |
|---|---|
| Top menu pill and round buttons | Screens; plan, settings, notifications, space and account at the end |
| Title and account value card | Free amount, with add, transfer and update a source |
| Day / week / month | All / household / only you |
| Calendar and transactions | Current week and the latest three movements |
| Chart cards | Goals first (progress as ticks), then set aside, last seven days, by category |
| Budget ruler | Set aside against the sources total, then where the money is |
| Assistant bar | Shortcuts and a search of goals, sources and screens (no assistant exists) |

Phones keep the bottom bar; goals stay on the first screen.

## Constraints kept

Financial rules, permissions and server unchanged. Private goals say "Só você", with a violet dashed edge.
WCAG 2.1 AA text contrast, 44px touch targets on phones, reduced motion. Secondary greys are darker than in the
reference for that reason.

## Direction contract

THESIS: A savings overview seen through frosted glass over a wallpaper; goals are the white cards.

OWN-WORLD: Teal glass ribbons and an orange disc on cool grey (`scripts/wallpaper.mjs`); clear glass for what
sits on the wallpaper, white frosted cards for what is read; pills and circles; Urbanist; tick bars, dot fields
and a ruler; green, red and violet only with meaning.

STORY: See what is free, act on it, read each goal's progress and what the month lacks.

FIRST VIEWPORT: Menu across the top; large thin title with the free-amount tray at left; filter centred; week and
movements at right; goal cards starting below, sources total tall at right; floating bar at the foot.

FORM: the reference above. seed: none (pinned): "deve ficar exatamente como está na imagem"

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
