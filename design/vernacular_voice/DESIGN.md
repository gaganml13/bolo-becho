---
name: Vernacular Voice
colors:
  surface: '#fef8f1'
  surface-dim: '#dfd9d2'
  surface-bright: '#fef8f1'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f9f3ec'
  surface-container: '#f3ede6'
  surface-container-high: '#ede7e0'
  surface-container-highest: '#e7e2db'
  on-surface: '#1d1b17'
  on-surface-variant: '#544438'
  inverse-surface: '#32302c'
  inverse-on-surface: '#f6f0e9'
  outline: '#867366'
  outline-variant: '#d9c2b3'
  surface-tint: '#904d00'
  primary: '#904d00'
  on-primary: '#ffffff'
  primary-container: '#f2994a'
  on-primary-container: '#663500'
  inverse-primary: '#ffb77d'
  secondary: '#4b57aa'
  on-secondary: '#ffffff'
  secondary-container: '#98a5fe'
  on-secondary-container: '#2a3789'
  tertiary: '#006d37'
  on-tertiary: '#ffffff'
  tertiary-container: '#44c473'
  on-tertiary-container: '#004c24'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#ffdcc3'
  primary-fixed-dim: '#ffb77d'
  on-primary-fixed: '#2f1500'
  on-primary-fixed-variant: '#6e3900'
  secondary-fixed: '#dfe0ff'
  secondary-fixed-dim: '#bbc3ff'
  on-secondary-fixed: '#000e5f'
  on-secondary-fixed-variant: '#323f91'
  tertiary-fixed: '#7efba4'
  tertiary-fixed-dim: '#61de8a'
  on-tertiary-fixed: '#00210c'
  on-tertiary-fixed-variant: '#005228'
  background: '#fef8f1'
  on-background: '#1d1b17'
  surface-variant: '#e7e2db'
typography:
  display-hero:
    fontFamily: Noto Sans
    fontSize: 36px
    fontWeight: '700'
    lineHeight: 48px
  headline-lg:
    fontFamily: Noto Sans
    fontSize: 30px
    fontWeight: '700'
    lineHeight: 40px
  headline-md:
    fontFamily: Noto Sans
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 34px
  headline-sm:
    fontFamily: Noto Sans
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  body-lg:
    fontFamily: Noto Sans
    fontSize: 19px
    fontWeight: '500'
    lineHeight: 30px
  body-md:
    fontFamily: Noto Sans
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
  label-vernacular-primary:
    fontFamily: Noto Sans
    fontSize: 20px
    fontWeight: '700'
    lineHeight: 28px
  label-english-secondary:
    fontFamily: Noto Sans
    fontSize: 13px
    fontWeight: '500'
    lineHeight: 18px
    letterSpacing: 0.02em
  caption:
    fontFamily: Noto Sans
    fontSize: 15px
    fontWeight: '500'
    lineHeight: 22px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-tablet: 1.5rem
  margin: 1.25rem
  margin-tablet: 2rem
  space-xs: 0.375rem
  space-sm: 0.75rem
  space-md: 1.25rem
  space-lg: 1.75rem
  space-xl: 2.5rem
---

## Brand & Style

The design system is crafted specifically for micro-entrepreneurs, rural artisans, Self-Help Group (SHG) members, and local merchant communities across India. Built for audiences who may face low text literacy but possess high visual, cultural, and conversational fluency, the experience prioritizes voice input, immediate auditory confirmation, and generous touch interfaces.

The emotional signature is warm, auspicious, reassuring, and empowering. It removes cognitive anxiety through physical metaphors and celebratory feedback. The visual design draws from modern Indian vernacular design—blending the warmth of auspicious festive marigolds with the trust and stability of foundational indigo, rendered within a tactile, accessible, and ultra-legible digital surface.

## Colors

The palette balances energy with institutional trustworthiness:

- **Primary (Deep Saffron / Warm Marigold - `#F2994A`):** Used for primary conversion zones, the glowing voice record states, and vital forward actions.
- **Secondary / Contrast Accent (Deep Indigo - `#2D3A8C`):** Provides anchor weight, grounding headers, and high-contrast structural controls.
- **Tertiary / Success (Indian Emerald Green - `#27AE60`):** Communicates confirmed listings, completed sales, and validated speech captures.
- **Warning & Clarification (Warm Amber - `#F2C94C`):** Flags items needing seller voice clarification or review.
- **Surfaces & Canvases:**
  - Base Background: Warm Cream (`#FFF9F2`)
  - Elevated Cards: Warm-tinted white (`#FFFDF9`)
  - Outlines & Separators: Soft Warm Almond (`#EEDDC8`)
- **Text Layers:** Primary typography sits at Deep Charcoal Indigo (`#1A214D`) for WCAG AAA compliance against cream backgrounds, while secondary descriptions use Warm Slate (`#5A6282`).

## Typography

Noto Sans serves as the universal typeface, selected for comprehensive Unicode support across Devanagari, Kannada, Tamil, Telugu, and other Indic scripts alongside Latin.

### Rules & Hierarchy:
- **Baseline Readability Floor:** Body text never drops below 18px (`body-md`), ensuring instant readability for older users or individuals with early-stage presbyopia in bright outdoor daylight.
- **Bilingual Stacking Pattern:** All fundamental prompts, actions, and card titles follow a stacked dual-language hierarchy:
  - Top Level: Regional vernacular script (e.g., Hindi or Kannada) rendered in `label-vernacular-primary` (20px Bold).
  - Bottom Level: English translation rendered in `label-english-secondary` (13px Medium, 65% opacity Warm Slate).
- **Line Heights:** Set generously (1.4x - 1.6x) to prevent matra and conjunct clipping common in non-Latin Indic scripts.

## Layout & Spacing

The layout is built for direct mobile ergonomics with thumb-friendly controls anchored to the lower two-thirds of the viewport.

- **Grid Architecture:** 4-column fluid layout on mobile viewports with 16px (`1rem`) gutters and 20px (`1.25rem`) safe screen margins. Tablet expands to an 8-column layout with 24px (`1.5rem`) gutters.
- **Touch Target Enforcements:** Any interactive affordance has a strict minimum dimension of 56px × 56px with a minimum 12px dead-space buffer between adjacent click points.
- **Bottom Canvas Docking:** Complex forms and horizontal tabs are eliminated; views are structured as step-by-step full-width cards terminating above a permanent floating action zone.

## Elevation & Depth

Visual depth avoids cold drop shadows, relying on warm ambient halation, physical card layering, and tonal boundaries to communicate tactile affordances:

- **Base Cards (Resting):** `0px 2px 8px rgba(45, 58, 140, 0.05)`, edged with a 1px solid border of Soft Warm Almond (`#EEDDC8`).
- **Interactive Tiles & Selectable Containers (Raised):** `0px 6px 16px rgba(45, 58, 140, 0.08)`, edged with a 1.5px border that transitions to primary Marigold when focused.
- **Voice Mic FAB (Elevated & Active):** 
  - Resting: `0px 10px 24px rgba(242, 153, 74, 0.35)`.
  - Active Voice Listening: Quad-stage radiating concentric pulses (`0px 0px 0px 8px rgba(242, 153, 74, 0.25)`, `0px 0px 0px 16px rgba(242, 153, 74, 0.15)`, `0px 0px 0px 28px rgba(242, 153, 74, 0.08)`).
- **Modals & Drawers:** High blur backdrops (`rgba(26, 33, 77, 0.4)` overlay) combined with `0px -8px 32px rgba(45, 58, 140, 0.16)`.

## Shapes

The design system employs a soft, protective curvature scale. Hard, sharp geometric corners are avoided to create a welcoming, approachable tool:

- **Cards and Sheet Containers:** Set to `rounded-lg` (16px) and `rounded-xl` (24px).
- **Interactive Chips & Filter Bubbles:** Pill-shaped (`rounded-full`, 9999px) to convey touchable, toggle-friendly badges.
- **Buttons and Input Surfaces:** Fixed to 16px roundedness to maintain a consistent tactile silhouette across all operational states.

## Components

### 1. Giant Voice Mic System (Signature Component)
- **Dimensions:** 96px × 96px circle, centered at the bottom edge within the lower primary thumb reach zone (24px above screen base).
- **Default State:** Deep Marigold background (`#F2994A`), crisp white 40px microphone iconography, prominent double shadow.
- **Listening State:** Transitions to an animated concentric ripple state expanding outward up to 140px. Displays a real-time white oscillating waveform container directly above the button.
- **Prompt Badge:** A pill badge anchored directly above the mic reading "बोलिए..." (Speak now) in 18px Bold.

### 2. Bilingual Action Buttons
- **Height:** 56px minimum.
- **Visuals:** Primary filled variant uses Deep Indigo (`#2D3A8C`) with white vernacular typography stacked above secondary English text. Secondary variant uses Warm White (`#FFFDF9`) with a 2px Deep Indigo outline.
- **Haptics & Micro-Feedback:** Sustained tactile click feel with a 0.98x spring scale depression on touch.

### 3. Audio Listing Card
- **Layout:** Generous padded container (20px padding) with image thumbnail (80px × 80px, 12px border radius).
- **Content:** Large vernacular item name, auto-calculated price badge in Indian Emerald Green (`#27AE60`), and a circular "Tap to Listen" audio playback button (48px) allowing the user to hear what they dictated.

### 4. Interactive Voice Inputs
- **Visuals:** Replaces intimidating traditional form fields with conversational voice transcription blocks. Displays an animated audio waveform alongside transcribed text appearing word-by-word with immediate voice-playback reassurance.

### 5. Checkboxes, Radios, and Status Chips
- **Sizing:** 32px checkboxes and radio circles contained inside generous 56px touchable list rows.
- **Chips:** 48px height, containing a leading vernacular icon, high-contrast label, and clear toggle state (Solid Marigold fill when selected; Cream with Almond border when inactive).