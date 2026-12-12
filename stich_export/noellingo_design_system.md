---
name: "NoelLingo — Winter Midnight Study Design System"
description: "A clean, softly rounded Christmas-themed design system for personal English learning, pairing deep winter midnight surfaces with emerald pine, crimson berry, starlight gold, tactile 3D card depth, and gentle ambient lighting on interaction."
---

## Overview

NoelLingo is a personal English learning web application set in a calm, clean Winter Midnight Christmas atmosphere. Instead of warm beige or cream tones, it uses deep midnight-slate surfaces paired with emerald pine green, festive crimson berry, and soft starlight gold. Dark mode is the default study environment, allowing 3D flashcards, snowfall particles, and gentle golden ambient hover lighting to stand out clearly without eye strain.

## Colors

The palette pairs a crisp **Emerald Pine** primary (`#88D6AF` on dark, `#096444` on light) with a festive **Crimson Berry** secondary and **Starlight Gold** (`#EBC255`) tertiary, set against a **Winter Midnight** canvas (`#0B141F`) and layered slate card surfaces (`#131C27`, `#17202B`). Dark mode is the default study environment; light mode uses cool snow-white (`#F8F9FF`) with zero beige or skin-tone hues.

- **Primary (Emerald Pine):** Drives primary study actions, active progress, and mastered vocabulary states.
- **Secondary (Crimson Berry):** Highlights daily streaks, festive badges, and key interactive callouts.
- **Tertiary (Starlight Gold):** Powers gentle ambient hover glows, star achievements, and phonetic/audio highlights.
- **Surfaces:** Step outward from `#0B141F` (canvas) to `#131C27` (grouped panels) and `#17202B` / `#222B36` (elevated 3D cards).

```yaml
colors:
  light:
    primary: "#096444"
    on-primary: "#FFFFFF"
    primary-container: "#2E7D5B"
    on-primary-container: "#D0FFE3"
    secondary: "#B71D33"
    on-secondary: "#FFFFFF"
    secondary-container: "#FE5360"
    on-secondary-container: "#5B0011"
    tertiary: "#6D5400"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#8B6B00"
    on-tertiary-container: "#FFF3DD"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#F8F9FF"
    on-background: "#131C27"
    surface: "#F8F9FF"
    surface-dim: "#D2DBEA"
    surface-bright: "#F8F9FF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#EEF4FF"
    surface-container: "#E5EEFE"
    surface-container-high: "#E0E9F8"
    surface-container-highest: "#DAE3F3"
    on-surface: "#131C27"
    surface-variant: "#DAE5DC"
    on-surface-variant: "#3F4943"
    outline: "#6F7A72"
    outline-variant: "#BEC9C1"
    inverse-surface: "#28313D"
    inverse-on-surface: "#EAF1FF"
    inverse-primary: "#88D6AF"
    shadow: "#000000"
    scrim: "#000000"
  dark:
    primary: "#88D6AF"
    on-primary: "#003824"
    primary-container: "#2E7D5B"
    on-primary-container: "#D0FFE3"
    secondary: "#FFB3B3"
    on-secondary: "#680014"
    secondary-container: "#9F0225"
    on-secondary-container: "#FFA8A8"
    tertiary: "#EBC255"
    on-tertiary: "#3E2E00"
    tertiary-container: "#8B6B00"
    on-tertiary-container: "#FFF3DD"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#0B141F"
    on-background: "#DAE3F3"
    surface: "#0B141F"
    surface-dim: "#0B141F"
    surface-bright: "#313A46"
    surface-container-lowest: "#060F19"
    surface-container-low: "#131C27"
    surface-container: "#17202B"
    surface-container-high: "#222B36"
    surface-container-highest: "#2C3541"
    on-surface: "#DAE3F3"
    surface-variant: "#3F4943"
    on-surface-variant: "#BEC9C1"
    outline: "#89938C"
    outline-variant: "#3F4943"
    inverse-surface: "#DAE3F3"
    inverse-on-surface: "#28313D"
    inverse-primary: "#176B4B"
    shadow: "#000000"
    scrim: "#000000"
```

## Typography

**Quicksand** brings a soft, friendly, gently rounded geometric character to English vocabulary words and section headlines. **Source Sans 3** ensures effortless bilingual legibility for Vietnamese explanations, example sentences, and UI controls. **Source Code Pro** renders IPA phonetic transcriptions and keyboard shortcut hints with crisp alignment.

```yaml
typography:
  display-lg:
    fontFamily: "Quicksand"
    fontSize: 44px
    fontWeight: 700
    lineHeight: 52px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Quicksand"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 40px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Quicksand"
    fontSize: 34px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.25px
  headline-lg-mobile:
    fontFamily: "Quicksand"
    fontSize: 26px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: 0px
  headline-md:
    fontFamily: "Quicksand"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: 0px
  headline-sm:
    fontFamily: "Quicksand"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Quicksand"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Source Sans 3"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Source Sans 3"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Source Sans 3"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Source Sans 3"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.25px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
```

## Layout & Spacing

The layout uses a clean **Fixed-Max-Width Grid** (`max-w-[1200px]`) on desktop with generous breathing room and a two-column split for the Cozy Winter Study Desk (focused 3D flashcard stage on the left, daily holiday lesson path & quick practice on the right). On mobile, columns collapse into a single vertical flow with comfortable 16px–24px gutters. All spacing follows an 8px base rhythm (with a 4px half-step for compact badges).

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on **tonal surface stepping** paired with **soft 3D layered shadows** and **gentle interactive ambient lighting**. Cards sit on `#FFFFFF` over the `#FFF8F2` snow-cream canvas with a whisper-thin `1px` `outline-variant` border and diffused warm-tinted shadows (`rgba(37, 26, 0, 0.06)`). On hover or focus, interactive 3D cards lift subtly along the Z-axis and reveal a soft radial candlelight glow (`#BDAC42` / `#9CD596` at 12%–18% opacity) following the cursor, creating warmth without harsh neon contrast.

## Shapes

Every container uses **softly rounded corners** ("bo góc nhẹ nhàng") so the interface feels approachable and tactile—never sharp-edged, never overly bubbly.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 16px
  lg: 20px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Motion is fluid, tactile, and purposeful. Interactive buttons and chips respond in `150ms` with subtle scale and ambient glow; 3D flashcards use `500ms` spring-like deceleration for `rotateY(180deg)` flips and smooth `transform` perspective tilt on pointer movement. Background snowfall particles drift slowly at low opacity (`0.35`) so they never distract from reading. All animations animate `transform` and `opacity` only and respect `prefers-reduced-motion`.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  card-flip:
    duration: 500ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  surface-enter:
    duration: 300ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  ambient-glow:
    duration: 280ms
    delay: 0ms
    timingFunction: ease-out
```

## Voice & Content Strategy

The interface speaks in a warm, encouraging bilingual voice: **Vietnamese** for navigation, instructions, and meaning explanations; **English** for target vocabulary, IPA phonetics, and festive example sentences. Labels are concise verb phrases ("Nghe phát âm", "Lật thẻ 3D", "Kiểm tra nhanh") in sentence case, avoiding robotic jargon. Numbers use `tabular-nums` for streaks, XP, and daily word counts.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
