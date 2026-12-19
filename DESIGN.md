# Design

Where design work starts. Decision contracts in `docs/decisions/` own every
rule; this file holds values and points at the contract that owns each element.

## Values

Source: `app/globals.css`. Update this section when that source changes.

| Token | Light | Dark |
| --- | --- | --- |
| `background` | `oklch(1 0 0)` | `oklch(0.145 0.008 326)` |
| `foreground` | `oklch(0.145 0.008 326)` | `oklch(0.985 0 0)` |
| `primary` | `oklch(0.508 0.118 165.612)` | `oklch(0.432 0.095 166.913)` |
| `primary-foreground` | `oklch(0.979 0.021 166.113)` | `oklch(0.979 0.021 166.113)` |
| `muted` | `oklch(0.96 0.003 325.6)` | `oklch(0.263 0.024 320.12)` |
| `muted-foreground` | `oklch(0.45 0.03 322.5)` | `oklch(0.711 0.019 323.02)` |
| `destructive` | `oklch(0.577 0.245 27.325)` | `oklch(0.704 0.191 22.216)` |
| `border` | `oklch(0.922 0.005 325.62)` | `oklch(1 0 0 / 10%)` |
| `price-up` | `oklch(0.577 0.245 27.325)` | `oklch(0.704 0.191 22.216)` |
| `price-down` | `oklch(0.546 0.245 262.881)` | `oklch(0.707 0.165 254.624)` |
| `warning` | `oklch(0.49 0.11 60)` | `oklch(0.82 0.12 80)` |
| `warning-surface` | `oklch(0.975 0.03 85)` | `oklch(0.27 0.04 70)` |
| `warning-border` | `oklch(0.86 0.08 80)` | `oklch(0.42 0.07 70)` |
| `line-now` | `primary` | `oklch(0.696 0.17 162.48)` |
| `line-prev` | `oklch(0.62 0.01 322)` | `oklch(0.6 0.01 322)` |

Text roles: body and table `text-base` (17px), secondary notes and chart labels `text-sm` (15px), figures in tables and the insight headline `text-lg` (19px), page and section titles `text-xl` (22px), key figures `text-2xl` (25px) and `text-3xl` (30px) on PC; font Pretendard.
Green text and marks use `line-now`, which stays readable on dark; `primary` is for filled buttons.
Breakpoint `pc` (960px): side column, and the jump bar moves from the bottom to the top.
Radius and spacing: `--radius` 0.625rem; control height `h-11` (44px).

## Components

Source: `components/ui/`. Update this section when it changes.

- `Alert`
- `Badge`
- `Button`
- `Card`
- `Empty`
- `Field`
- `Input`
- `Label`
- `Select`
- `Separator`
- `Sonner`
- `Table`
- `Tabs`
- `Textarea`

## Rejected patterns

- Text smaller than 15px, or controls shorter than 44px → [ui-composition](docs/decisions/ui-composition.md)
- Price direction shown by color alone → [ui-composition](docs/decisions/ui-composition.md)
- A change computed in another currency than the value beside it → [ui-composition](docs/decisions/ui-composition.md)
- Red or blue for anything but a value going up or down → [ui-composition](docs/decisions/ui-composition.md)
- A floating chat button over the page → [ui-composition](docs/decisions/ui-composition.md)
- An explanation that appears only on hover → [ui-composition](docs/decisions/ui-composition.md)
- Raw colors instead of semantic tokens → [ui-composition](docs/decisions/ui-composition.md)
- Hand-built markup for UI that a shadcn component already provides → [ui-composition](docs/decisions/ui-composition.md)

## Map

- Text size and secondary text contrast → [ui-composition](docs/decisions/ui-composition.md)
- Button, select, tab, and date input height → [ui-composition](docs/decisions/ui-composition.md)
- Price up/down marks → [ui-composition](docs/decisions/ui-composition.md)
- Change currency and comparison basis → [ui-composition](docs/decisions/ui-composition.md)
- Waiting and normal status colors and marks → [ui-composition](docs/decisions/ui-composition.md)
- Folding of small, jumpy rows → [ui-composition](docs/decisions/ui-composition.md)
- Section explanations and where they open → [ui-composition](docs/decisions/ui-composition.md)
- Answer layout and its evidence table → [ui-composition](docs/decisions/ui-composition.md)
- Section jump bar → [ui-composition](docs/decisions/ui-composition.md)
- Date and late-data wording → [ui-composition](docs/decisions/ui-composition.md)
- Source units and abbreviations on screen → [ui-composition](docs/decisions/ui-composition.md)
- Table columns on narrow screens, and the sideways-scroll hint → [ui-composition](docs/decisions/ui-composition.md)
- Page shell, section order, and narrow-screen stacking → [ui-composition](docs/decisions/ui-composition.md)
- Loading, empty, error, and disabled states → [ui-composition](docs/decisions/ui-composition.md)
