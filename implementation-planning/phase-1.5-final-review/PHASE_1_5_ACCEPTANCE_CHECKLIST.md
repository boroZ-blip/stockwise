# Phase 1.5 Acceptance Checklist

**Status key:** PASS = observed in this task; FAIL = observed failure;
NOT VERIFIED = could not be checked with available access.

**Overall: BLOCKED.** The implementation and local checks pass, but the required
preview deployment could not be created, so the milestone cannot be accepted as
reviewed on a preview URL yet.

---

## A. Design alignment

| # | Requirement | Status | Note |
| --- | --- | --- | --- |
| A1 | Login follows A01 as far as the auth architecture allows | PASS | Layout, type, colours, 48/54 px geometry; label says “Email address” by design |
| A2 | Access recovery follows A02 | PASS | Structure and copy match |
| A3 | Dashboard follows D01 | PASS | Same section order and components |
| A4 | Uses the permanent Figma exports, not the provisional UI | PASS | `design-reference/figma/` read-only; vectors re-exported |
| A5 | No fabricated inventory, sales or report metrics | PASS | `—` placeholders and “Phase 2” pills |
| A6 | Deviations documented | PASS | `FIGMA_COMPARISON_AND_DEVIATIONS.md` |
| A7 | No claim of pixel-perfect parity | PASS | Reviewed at structure/geometry level |

## B. Authentication

| # | Requirement | Status | Note |
| --- | --- | --- | --- |
| B1 | Email/password auth still uses existing Supabase implementation | PASS | `signInWithPassword` unchanged in architecture |
| B2 | Access recovery uses the existing Supabase recovery flow | PASS | `resetPasswordForEmail`; form renders |
| B3 | Auth errors are safe and clear | PASS | Generic “Invalid email or password.”; no account enumeration |
| B4 | Password recovery works end to end | NOT VERIFIED | No email sent; no set-password screen in the design |
| B5 | Sign-in and sign-out behaviour | PASS (local) | All four roles signed in; sign-out returns to `/login` |

## C. Dashboard and navigation

| # | Requirement | Status | Note |
| --- | --- | --- | --- |
| C1 | One shared dashboard for all roles | PASS | Same layout for Owner, Manager, Cashier, Inventory Staff |
| C2 | Five tabs visible for every role, same order | PASS | Dashboard, Inventory, POS, Reports, More |
| C3 | No tab hidden, filtered or reordered by role | PASS | `NAV_TABS` is role-independent |
| C4 | Unauthorized section shows a friendly explanation | PASS | “No access to …”, role named, no restricted data |
| C5 | A way back to an authorized section | PASS | “Back to Dashboard” |
| C6 | Navigation is not authorization | PASS | Server `requireAccount`/`can` checks retained |
| C7 | Direct URL access remains protected | PASS | `/inventory`, `/pos`, `/reports`, `/more`, `/dashboard` |
| C8 | RLS and existing policies unchanged | PASS | No file in `supabase/` modified |
| C9 | Quick actions do not expose unauthorized functions | PASS | Filtered by permission (3/1/2) |

## D. Responsive layout

| # | Requirement | Status | Note |
| --- | --- | --- | --- |
| D1 | Mobile layout at 390 × 844 | PASS | 390 px nav, dashboard height 844 |
| D2 | Desktop layout at 1280 × 900 | PASS | 390 px centred column, content 388 px |
| D3 | No unintended horizontal overflow | PASS | `scrollWidth === innerWidth` on every captured page |
| D4 | Controls readable and usable | PASS | 48 px inputs, 54/72 px targets, contrast checked |
| D5 | Desktop design exists | NOT VERIFIED / N/A | No desktop frame provided; centred column documented |

## E. Quality gates

| # | Requirement | Status | Note |
| --- | --- | --- | --- |
| E1 | TypeScript typecheck | PASS | exit 0 |
| E2 | Lint | PASS | exit 0 |
| E3 | Unit tests | PASS | 18/18 |
| E4 | Production build | PASS | Next.js 16.5.0, 12 routes |
| E5 | Browser checks | PASS (local) | 40/40 |
| E6 | Tests not weakened or bypassed | PASS | Only assertions updated to the approved five-tab decision |
| E7 | Existing Phase 1.5 verification scripts | PARTIAL | The ad-hoc CDP scripts were temporary and removed; an equivalent 40-check run was executed in this task |

## F. Delivery and boundaries

| # | Requirement | Status | Note |
| --- | --- | --- | --- |
| F1 | Clean Git checkpoint on a dedicated branch | PASS | `phase-1.5-final-review`, `fc36233` |
| F2 | Existing branch and commits preserved | PASS | `main` at `eee6070` unchanged; no reset/force-push |
| F3 | No secrets or generated junk committed | PASS | Secret scan clean; `.env*` and `.vercel/` ignored |
| F4 | Vercel **preview** deployment created | **FAIL** | Blocked: `TEAM_ACCESS_REQUIRED` — commit author not on the team |
| F5 | Preview URL recorded | **FAIL** | No serving URL exists |
| F6 | Deployed-preview behaviour verified | NOT VERIFIED | Depends on F4 |
| F7 | No production deployment or promotion | PASS | Nothing deployed; no `--prod` used |
| F8 | No database, RLS, auth or Vercel setting change | PASS | None issued |
| F9 | Phase 2 not started | PASS | No new module, route or business rule |
| F10 | Open business decisions not resolved by assumption | PASS | Phase 2 readiness lists them as open |

## G. Acceptance blockers

1. **Vercel team access** — add the commit-author identity to team `boroZ`
   (`team_9OzScx7a6r3oTnStXIfQhRIV`) or associate the email with the Vercel
   account, then deploy a fresh preview. Blocked deployments cannot be
   redeployed.
2. **Deployed-preview verification** — all 18 preview checks in
   `DEPLOYED_PREVIEW_TEST_RESULTS.md` remain unverified until (1) is resolved.
3. **Password recovery end to end** — needs confirmed mail delivery and an
   approved set-password screen; neither exists yet.

Until (1) and (2) are cleared, Phase 1.5 should be reported as *implemented and
locally validated, preview blocked*, not as accepted.
