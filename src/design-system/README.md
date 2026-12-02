# Elaasar Cash Design System

Reusable UI primitives, top-layer overlays, and unified color palette for the entire website.

## Folder Structure

```
src/design-system/
├── index.js                      # Public barrel export
├── tokens.css                    # CSS custom properties (light/dark, top-layer rules)
├── tokens/
│   ├── index.js
│   └── palette.js                # Fixed Brand / Neutral / Semantic / Channel JS tokens
├── utils/
│   ├── cn.js                     # Class name combiner
│   └── topLayer.js               # closedBy / Popover / Anchor Positioning fallbacks & ariaNotify
└── components/
    ├── Button/
    │   ├── Button.jsx            # Button, IconButton, ButtonGroup
    │   └── index.js
    ├── Input/
    │   ├── Input.jsx             # Input, Select, Textarea, FormField
    │   └── index.js
    ├── Popover/
    │   ├── Popover.jsx           # Popover, PopoverItem, PopoverSeparator, PopoverHeader
    │   └── index.js
    ├── Modal/
    │   ├── Modal.jsx             # Modal, ModalHeader, ModalBody, ModalFooter
    │   └── index.js
    ├── Sheet/
    │   ├── Sheet.jsx             # Sheet, SheetHeader, SheetBody, SheetFooter
    │   └── index.js
    └── Toast/
        ├── Toast.jsx             # ToastItem, ToastContainer, ToastProvider, useDesignToast
        └── index.js
```

## Color Palette (Fixed Website Tokens)

Available both in Tailwind (`bg-brand-600`, `text-ink-primary`, `bg-surface-elevated`, `border-line`, `bg-success-50`, `bg-warning-500`, `bg-danger-600`, `bg-info-50`, `bg-neutral-100`) and CSS variables (`--ds-*`) as well as JS (`PALETTE` in `tokens/palette.js`):

- **Brand**: `brand-50..950` (`#e60000` default, adapts to `#e11d48` in dark mode)
- **Accent**: `accent-50..700` (Indigo)
- **Neutral**: `neutral-0..950` (Cool Slate)
- **Semantic**: `success` (Emerald), `warning` (Amber), `danger` (Rose), `info` (Blue)
- **Role Aliases**: `surface.{canvas, DEFAULT, elevated, subtle, muted}`, `ink.{primary, secondary, muted, inverse, brand}`, `line.{DEFAULT, subtle, strong, focus}`
- **Payment Channels**: `PALETTE.channels.{drawerCash, vodafoneCash, instapay, bankAccounts, fawry, obay, masary}`

## Component Variants Quick Reference

- **`Button`**:
  - `variant`: `'primary' | 'secondary' | 'outline' | 'ghost' | 'soft' | 'success' | 'warning' | 'danger' | 'info' | 'link'`
  - `size`: `'xs' | 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm' | 'icon-lg'`
  - `rounded`: `'sm' | 'md' | 'lg' | 'full'`
  - Extra: `loading`, `loadingText`, `startIcon`, `endIcon`, `fullWidth`, `IconButton`, `ButtonGroup`

- **`Input` / `Select` / `Textarea` / `FormField`**:
  - `variant`: `'default' | 'filled' | 'outline' | 'ghost' | 'flushed'`
  - `size`: `'sm' | 'md' | 'lg'`
  - `state`: `'default' | 'error' | 'success' | 'warning'`
  - Extra: `label`, `hint`, `error`, `prefix`, `suffix`, `startIcon`, `endIcon`, `clearable`, `tabularNums`, password toggle

- **`Popover`**:
  - `variant`: `'default' | 'card' | 'menu' | 'tooltip' | 'accent'`
  - `size`: `'auto' | 'sm' | 'md' | 'lg'`
  - `placement`: `'bottom-start' | 'bottom-end' | 'bottom' | 'top-start' | 'top-end' | 'top'`
  - Uses native `popover` API + CSS Anchor Positioning (`position-area` & `position-try-fallbacks`) with automatic JS coordinate fallback.

- **`Modal`**:
  - `variant`: `'default' | 'brand' | 'danger' | 'warning' | 'success' | 'info' | 'glass'`
  - `size`: `'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | 'full'`
  - Uses native `<dialog>` `showModal()` + `closedby` light dismiss + `pointerdown`/`pointerup` bounding-rect fallback.

- **`Sheet`**:
  - `side`: `'right' | 'left' | 'bottom' | 'top' | 'responsive'`
  - `variant`: `'default' | 'elevated' | 'subtle' | 'brand' | 'glass'`
  - `size`: `'sm' | 'md' | 'lg' | 'xl' | 'full'`

- **`Toast`**:
  - `variant`: `'success' | 'error' | 'danger' | 'warning' | 'info' | 'neutral' | 'brand'`
  - `appearance`: `'soft' | 'solid' | 'outline'`
  - `position`: `'bottom-left' | 'bottom-right' | 'bottom-center' | 'top-left' | 'top-right' | 'top-center'`
  - Includes `ToastProvider` + `useDesignToast()` for stackable notifications, pause-on-hover/focus, and `ariaNotify()` / `aria-live` announcements.
