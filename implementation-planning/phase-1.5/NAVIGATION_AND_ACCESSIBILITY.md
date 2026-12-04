# Stockwise — Navigation and Accessibility

**Decision source:** project owner, Phase 1.5 brief §2 (mandatory five-tab
navigation for every authenticated role).

---

## 1. The approved navigation

The application renders the same five tabs, in this order, for every
authenticated role:

| # | Tab | Route | Section name used in copy |
| --- | --- | --- | --- |
| 1 | Dashboard | `/dashboard` | Dashboard |
| 2 | Inventory | `/inventory` | Inventory |
| 3 | POS | `/pos` | Point of Sale |
| 4 | Reports | `/reports` | Reports |
| 5 | More | `/more` | More |

Implementation: `NAV_TABS` in `src/lib/auth/roles.ts`; rendered by
`src/components/app-nav.tsx`. The list has no role parameter, so there is no
code path that removes, hides, filters or reorders a tab by role.

This matches the design: all 19 `Bottom Navigation` instances in the Figma file
contain the same five tabs.

## 2. Behaviour for all four roles

Visibility is identical. What differs is the destination content, decided on the
server from the role's approved permission.

| Section | Required permission | Owner | Manager | Cashier | Inventory Staff |
| --- | --- | :-: | :-: | :-: | :-: |
| Dashboard | none (authenticated) | Full dashboard | Full dashboard | Full dashboard | Full dashboard |
| Inventory | `product.view` | Phase 2 placeholder | Phase 2 placeholder | Phase 2 placeholder | Phase 2 placeholder |
| POS | `sale.record` | Phase 2 placeholder | Phase 2 placeholder | Phase 2 placeholder | **Restriction message** |
| Reports | `report.view` | Phase 2 placeholder | Phase 2 placeholder | **Restriction message** | **Restriction message** |
| More | none (authenticated) | Account + sign out | Account + sign out | Account + sign out | Account + sign out |

Quick Actions on the Dashboard follow the same permissions:

| Role | Quick Actions shown |
| --- | --- |
| Owner / Manager | New Sale, Add Stock, Inventory Count |
| Cashier | New Sale |
| Inventory Staff | Add Stock, Inventory Count |

Verified in the browser for Owner, Manager, Cashier and Inventory Staff; the
three dashboard variants are captured in `screenshots/d01-dashboard-*.png`.

## 3. Unauthorised-tab behaviour

Selecting a tab the role may not use keeps the tab visible and opens the section
route, which renders the restriction message inside the normal shell:

- A white card with a 12 px radius and 1 px border.
- A 44 px tinted icon tile with the alert glyph.
- “No access to {section}” as an 18 SemiBold heading.
- “Your role ({role}) doesn't include {section}. Ask the Owner or Manager if you
  need access to this section.”
- A full-width 54 px primary “Back to Dashboard” action.
- The five-tab navigation remains visible; the blocked tab stays highlighted so
  the user can see where they are.

The message discloses only the signed-in user's own role and the section name.
It never lists records, counts, prices, names or identifiers, and the page does
not query a business table.

The Figma file has no access-denied screen or component, so this is a proposed
minimal treatment built from approved primitives; it is documented in
`FIGMA_VS_IMPLEMENTATION_REVIEW.md` §4.

Evidence:

- `screenshots/access-restricted-reports-cashier.png`
- `screenshots/access-restricted-pos-inventory-staff.png`

## 4. Server-side enforcement (unchanged, and not replaced by the UI)

Visible navigation is not authorization. The following layers are unchanged
from Phase 1 and still apply:

1. **Proxy** (`src/proxy.ts` → `src/lib/supabase/proxy.ts`) refreshes the
   Supabase session and redirects anonymous visitors away from
   `/dashboard`, `/inventory`, `/pos`, `/reports` and `/more`. A non-dashboard
   destination is preserved as `?next=`.
2. **Page gate** (`src/lib/auth/session.ts`) runs `requireAccount()` on every
   protected page. It loads the account and role from `user_account` and
   redirects unauthenticated or deactivated accounts.
3. **Section gate** — each section page re-checks `can(account.role, permission)`
   on the server. A restricted role receives the message page; no business query
   is executed.
4. **PostgreSQL RLS** protects the tables independently of the UI. No migration,
   policy, function or grant was changed in Phase 1.5.

A user who types `/reports` directly gets the same server-checked result as a
user who taps the tab. No client-side state can change the outcome.

Verified behaviour:

| Scenario | Result |
| --- | --- |
| Anonymous `/dashboard` | 307 → `/login` |
| Anonymous `/pos` | 307 → `/login?next=%2Fpos` |
| Manager `/reports` | 200, Phase 2 placeholder |
| Inventory Staff `/reports` | 200, restriction message, five tabs present |
| Inventory Staff `/pos` | 200, restriction message |
| Cashier `/pos` | 200, Phase 2 placeholder |
| Cashier `/reports` | 200, restriction message |
| Sign out from More | → `/login` |
| `/dashboard` after sign-out | → `/login` |

## 5. Accessibility

### Structure and semantics

- One `<nav aria-label="Main">` with a list of five links; each tab has an icon
  (`aria-hidden`) and a visible text label.
- The current tab carries `aria-current="page"`. Active state is therefore not
  communicated by colour alone.
- Each screen has one `<h1>`; dashboard sections use `<h2>` and
  `aria-labelledby`. The More account card has an `sr-only` heading.
- Forms use native `<form>`, `<label for>`, and `<button type="submit">`.
- Sign-in failure is announced with `role="alert"`; both fields receive
  `aria-invalid="true"` and the same red border drawn in A01.
- The access-restriction card is a labelled `<section>`.
- No modals, popovers, toasts, custom dropdowns or drag interactions exist, so no
  focus-trap or keyboard-trap code is needed.

### Keyboard and focus

- All interactive elements are native links or buttons and are reachable with
  Tab in visual order.
- Focus is visible everywhere through a 2 px `#2563EB` outline with a 2 px
  offset (`:focus-visible` in `globals.css`).
- The 44 px back control on A02 is a link with an accessible name (“Back to sign
  in”).
- Sign-out is a form submission and works with Enter/Space.

### Touch targets and contrast

| Element | Size | Notes |
| --- | --- | --- |
| Bottom tab | 78 × 79 px | Well above 44 × 44 |
| Primary button | 358 × 54 px | |
| Quick action | 173 × 72 px | |
| Input | 358 × 48 px | |
| Back control (A02) | 44 × 44 px | |
| “View” text link | 38 × 24 px | Meets WCAG 2.2 AA 24 × 24 minimum |

Measured contrast on white:

| Token | Ratio | Use |
| --- | --- | --- |
| `#0F172A` (`sw/text`) | 17.8:1 | Titles, primary text |
| `#475569` (`sw/text-secondary`) | 7.5:1 | Labels, body |
| `#64748B` (`sw/text-muted`) | 4.75:1 | Nav labels, placeholders, dashes |
| `#2563EB` (`sw/primary`) | 5.1:1 | Links, active tab, primary button fill |
| `#DC2626` (`sw/error`) | 4.8:1 | Error text and borders |

All meet WCAG AA for normal text. The 10 px navigation label is the design's
size; it is small but its contrast passes.

### Known accessibility limitations

- No automated axe/Lighthouse audit was run.
- There is no skip link; the shell is a single column with a short tab order, but
  a skip link should be considered when module content grows.
- The active-tab colour and `aria-current` are correct, but a screen-reader user
  is not told that a tab is restricted until they activate it. Announcing
  restricted tabs would require a product decision (the owner explicitly
  requires the tabs to remain visible and unstyled as unavailable).
- Password recovery error/success states are announced with `role="alert"` only
  for errors; the success panel is not in a live region. The form replaces
  itself, so focus lands at the document start in some browsers.
