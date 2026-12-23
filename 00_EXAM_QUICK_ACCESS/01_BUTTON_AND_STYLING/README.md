# 01 — Button and Styling

## Shortcuts & Verified Original Paths
| Shortcut (`EDIT_*` symlink / `.cmd`) | Original File (click in Preview) | Scope |
| --- | --- | --- |
| `EDIT_BUTTON_STYLES.tsx` / `.cmd` | [`src/ui/kit.tsx`](../../src/ui/kit.tsx) | **Entire app** |
| `EDIT_GLOBAL_STYLES.css` / `.cmd` | [`src/index.css`](../../src/index.css) | **Entire app** |
| `EDIT_SIDEBAR_AND_NAV_STYLES.tsx` / `.cmd` | [`src/App.tsx`](../../src/App.tsx) | Shell, sidebar & mobile header |
| `EDIT_ANIMATIONS_AND_ACCESS_DENIED.tsx` / `.cmd` | [`src/ui/motion.tsx`](../../src/ui/motion.tsx) | Transitions, progress bar & restricted screen |

## What Each File Does & Key Symbols
- **`src/ui/kit.tsx`**: Exports `Button` (`variant`: `'primary' | 'secondary' | 'ghost' | 'outline' | 'danger' | 'success'`, `size`: `'sm' | 'md'`), `Badge` (`tones`), `Card`, `Stat`, `Tabs`, and `inputCls`.
- **`src/index.css`**: Tailwind v4 `@theme` color/font tokens (`--color-indigo`, `--color-indigo-deep`, `--color-success`, `--color-danger`, `--color-warning`, `--font-sans`, `--font-mono`), `@layer base` (`body`, scrollbars), and `@layer components` (`.tbl`, `.skeleton`).
- **`src/App.tsx`**: `Shell` (`renderGroup`, `renderNavContent`) renders the sidebar links, active pill (`bg-[#EEF2FF] border-[#C7D2FE]`), and Logout button (`text-[#DC2626]`).
- **`src/ui/motion.tsx`**: `PageTransition`, `AnimatedProgressBar` (`colorClass`), and `AccessDenied` (has its own inline back button).

## Step-by-Step Common Exam Tasks

### Task A: Change all Primary Button colors (entire app)
1. Open `EDIT_BUTTON_STYLES.tsx` (`src/ui/kit.tsx`).
2. Find `export function Button` (around line 15).
3. Update the `primary` entry inside `const v = { ... }`:
```tsx
// Example: change primary buttons from Indigo to Emerald
primary: 'bg-[#059669] text-white hover:bg-[#047857] font-semibold shadow-xs',
```
4. Save — Vite HMR updates every page immediately.

### Task B: Change a single button's style (one page only)
Do **not** edit `kit.tsx`. Pass `variant` or `className` directly on that page's `<Button>`:
```tsx
<Button variant="success" className="px-5">Complete Sale</Button>
```

### Task C: Change global theme colors or fonts
1. Open `EDIT_GLOBAL_STYLES.css` (`src/index.css`).
2. Edit tokens inside `@theme { ... }`:
```css
@theme {
  --color-indigo: #4f46e5;
  --color-indigo-deep: #4338ca;
  --color-success: #16a34a;
  --color-danger: #ef4444;
  --font-sans: 'Plus Jakarta Sans', 'Inter', ui-sans-serif, system-ui, sans-serif;
}
```
3. Note: many components use explicit hex classes like `bg-[#4F46E5]` rather than `bg-indigo`, so update `kit.tsx` too for full visual consistency.

### Task D: Change active sidebar item highlight
1. Open `EDIT_SIDEBAR_AND_NAV_STYLES.tsx` (`src/App.tsx`).
2. Find `renderGroup` (around line 240) and update the active text color and `motion.span` pill background/border.

## Scope: One Page vs. Entire App
- **Entire app:** `src/ui/kit.tsx`, `src/index.css`, `src/ui/motion.tsx`.
- **Single area:** `className` / `variant` on a `<Button>` inside one page file; `renderGroup` in `src/App.tsx` (sidebar only).

## Do NOT Modify
- `@import 'tailwindcss';` at the top of `src/index.css`.
- `html, body, #root { height: 100%; }` (POS sticky footer relies on full viewport height).
- `...p` prop forwarding or `disabled:pointer-events-none` inside `Button`.
- `NAV_ITEMS` `path`, `roles`, `requiredPerm`, or `requiredAnyPerm` unless intentionally changing route permissions.

## Common Mistakes & How to Avoid Them
- **Changing `kit.tsx` for a one-page request:** Always check if the exam asks for "all buttons" (edit `kit.tsx`) or "this page's button" (edit that page).
- **Misspelling Tailwind arbitrary hex brackets:** Always write `bg-[#059669]` (with `#` inside brackets) or no background appears.
- **Forgetting dark/light contrast:** Ensure white text stays readable on darker button fills (test hover state too).
