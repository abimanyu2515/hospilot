# ClearClaim design

How the ClearClaim interface looks and behaves, and why. Read this before changing the
frontend. Tokens live in `frontend/src/app/globals.css`; this file explains them.

## Brief

- **Product:** ClearClaim, an AI-assisted health-insurance claims review tool (demo).
- **Audience:** claims reviewers at a payer, plus people watching a demo of it.
- **Primary job:** show what needs a decision next and let a reviewer open any claim
  without losing their place in the queue.
- **Constraint:** all data is synthetic. Nothing on screen may suggest real patients or
  real AI output. Features that are not built say so plainly.

## What we took from the references

Research covered consumer insurance and healthcare sites praised in 2026 roundups, plus
writing on claims-reviewer tooling. We took principles, not looks: nothing here copies a
brand's colors, type, or layout.

| Reference | What it does well | What ClearClaim takes from it |
| --- | --- | --- |
| Oscar Health | Makes insurance legible to people who have never dealt with it, while staying trustworthy | Plain-language labels next to every code; no insurance jargon without a gloss |
| Lemonade | Shows a claim as a visible, fast process; AI hands off to a human when unsure | A per-claim stage track; AI and human roles kept explicit |
| Zocdoc | One strong brand field color, and a separate deep color reserved for actions | Color has jobs: one color only for form structure, one only for actions |
| One Medical | A deliberately small palette and a humanist type system | Few colors, one family for reading, one for headlines |
| Claims-reviewer case studies (AR portal, ServiceNow claims workspaces) | Decision-first layouts with a "next action" for every claim; status buckets; avoiding tab-switching | Every claim states its next action; status filters with counts; list and detail side by side, never a page change |

## Concept: the claim sheet

Every US medical claim descends from a paper form, the CMS-1500, printed in red
"drop-out" ink so scanners can lift the typed data off the grid. Reviewers know that red
grid and its numbered boxes on sight. ClearClaim uses it as its one bold idea: the selected
claim is shown as a **sheet** of ruled boxes in drop-out red, with the data typed over it
in dark ink, and each box carries its real form box number (24A, 24D, 21…).

The box numbers are information, not decoration: they tell a reviewer where each value
sits on the source form. Everything around the sheet stays quiet.

## Color

| Token | Hex | Job |
| --- | --- | --- |
| `ink` | `#1A2238` | All text and data. A deep blue-black, like ballpoint ink |
| `paper` | `#FFFFFF` | Surfaces: the sheet, the queue |
| `desk` | `#EEF0F4` | Page background, the desk the sheet sits on |
| `dropout` | `#D93A3A` | Form structure only: box numbers, sheet rules (at low opacity). Never for buttons or status |
| `action` | `#2541B2` | Interactive elements only: selection, focus rings, buttons, links |
| `muted` | `#5B6478` | Secondary text, field labels |

Status colors are functional and only appear in status badges and filter counts:
received `#5B6478`, in review `#2541B2`, needs info `#A15C07`, approved `#1F7A4D`,
denied `#9E1F4F` (a wine red, kept distinct from `dropout`).

All text pairs meet WCAG AA. `dropout` box numbers are 11px+ bold on white (contrast
4.55:1).

## Type

- **Bricolage Grotesque** (variable, width and optical-size axes) for the page headline,
  claim numbers, and the billed amount. Its ink-trap details echo the printed-form theme.
  Headlines use tight tracking and a slightly condensed width.
- **Public Sans** for everything else. Built for US government forms; plain, highly
  legible, with tabular figures for amounts and dates.
- No monospace. Codes and amounts use Public Sans tabular numerals.
- Scale (1.25 ratio): 12 / 14 / 16 / 20 / 25 / 31 / 39px. Body 16px, line-height 1.5.
- Sentence case everywhere. No all-caps labels, no eyebrow text above headings.

## Layout

```
┌──────────────────────────────────────────────────────────────┐
│ ClearClaim                          Synthetic demo data      │  header
├──────────────────────────────────────────────────────────────┤
│ Claims to review                                             │
│ One line on what this tool does.                             │
│ [All 3] [Received 1] [In review 1] [Needs info 1] …          │  status filters
├────────────────────────┬─────────────────────────────────────┤
│ Queue                  │  Claim sheet (selected claim)       │
│ ▌DEMO-0001  $145.00    │  ┌24A────────┬24D─────┬21──────────┐│
│  Example Family Clinic │  │Sep 14 2026│99213   │J06.9 …     ││
│  Assign a reviewer     │  ├33─────────┴────────┴24F─────────┤│
│ DEMO-0002  $1,280.00   │  │Example Family Clinic│ $145.00   ││
│ …                      │  └─────────────────────┴───────────┘│
│                        │  Stage track · Next action · AI     │
└────────────────────────┴─────────────────────────────────────┘
```

- Desktop (≥1024px): queue 5/12, sheet 7/12; the sheet is sticky so it stays in view.
- Below 1024px: queue then sheet, stacked; choosing a claim scrolls the sheet into view.
- All content is left-aligned. Amounts are right-aligned within their box.
- Max content width 1200px.

## Components

- **Status filters:** a row of toggle buttons with counts, including zero counts, so the
  reviewer sees the shape of the queue at a glance. Filtering to an empty bucket shows a
  short empty state.
- **Queue rows:** claim number, provider, amount, status, and the next action. The
  selected row has a 3px `action` bar on its left edge. Arrow keys move the selection.
- **Claim sheet:** ruled boxes with real CMS-1500 box numbers. Diagnosis codes show their
  public ICD-10-CM description. Procedure codes show only the code (CPT descriptions are
  licensed).
- **Stage track:** Received, In review, Decided. A real sequence, so numbering is
  allowed. "Needs info" shows as a paused In review stage.
- **Next action:** one sentence derived from status; the first thing under the sheet.
- **AI findings:** a clearly labeled placeholder stating checks are not connected in this
  build. Never show invented findings.

## Motion

One moment only: when a claim is selected, its sheet values fade in over 180ms, like ink
settling. Hover and focus states change color without movement. Everything is disabled
under `prefers-reduced-motion`.

## Writing

- Plain verbs, sentence case, no exclamation marks.
- Name things as a reviewer would: "Needs info", not "Pending-RFI".
- Errors say what happened and what to do: "Can't reach the ClearClaim API at
  http://localhost:8000. Start the backend, then try again."
- Empty states invite the next step.

## Quality floor

Responsive to 360px wide; visible `action`-colored focus rings; reduced motion respected;
landmarks and headings in order; status never conveyed by color alone (badges carry text).

## Sources

- [10 Best Insurance Website Designs of 2026, Azuro Digital](https://azurodigital.com/insurance-website-examples/)
- [14 Best Insurance Website Designs 2026, Krishaweb](https://www.krishaweb.com/blog/best-insurance-website-designs/)
- [Simple design is what you need, not what you want (Oscar), First Round Review](https://review.firstround.com/simple-design-is-what-you-need-not-what-you-want-1/)
- [27 Insurance Website Designs for Your Inspiration, Vandelay Design](https://www.vandelaydesign.com/?p=57191)
- [The secret behind Lemonade's instant insurance, Lemonade](https://www.lemonade.com/blog/secret-behind-lemonades-instant-insurance/)
- [One Medical brand guidelines](https://www.onemedical.com/brand-guidelines/)
- [Zocdoc's new identity puts a friendly face on health care, Fast Company](https://www.fastcompany.com/3056755/zocdocs-new-identity-puts-a-friendly-face-on-health-care)
- [RCM claims portal case study](https://sumitverma25.github.io/Portfolio/assets/RCM%20Case%20Study.pdf)
- [Insurance claims landing pages and workspaces, ServiceNow](https://www.servicenow.com/docs/r/ji07O0rsHXGmjRdUgRbfLw/NZbYSSH80LPwV93KoAcCHQ)
- [6 steps to improving the claims adjudication process, Experian](https://www.experian.com/blogs/healthcare/6-steps-to-improving-the-claims-adjudication-process/)
