# Stockwise — Figma vs Implementation Review

**Reference:** `design-reference/figma/` (exported 2026-12-04, 2× PNG)
**Implementation:** running application, captured at an explicit 390 × 844
viewport with headless Chrome (`screenshots/`)
**Method:** visual comparison plus measured pixel bands from the reference PNGs
and `getBoundingClientRect()` values from the running pages. No pixel-perfect
match is claimed.

---

## 1. A01 — Login

### Reference (failed-sign-in state)

![A01 reference](../../design-reference/figma/screenshots/a01-login.png)

### Implementation — failed sign-in

![A01 implementation error](screenshots/a01-login-error.png)

### Implementation — default state (not drawn in Figma)

![A01 implementation default](screenshots/a01-login-default.png)

### Findings

| Item | Reference | Implementation | Result |
| --- | --- | --- | --- |
| Wordmark | “Stockwise”, Inter 28 Bold, centred | same | Match |
| Subtitle | “Inventory & POS for small retail businesses”, 16 Regular `#475569` | same | Match |
| Field labels | 14 Medium `#475569` | same | Match |
| Field width | 358 px (16 px insets) | 358 px | Match |
| Field height | 48 px (measured; token doc says 44) | 48 px | Match after correction |
| Field radius / border | 12 px / 1 px `#E2E8F0` | 12 px / 1 px `#E2E8F0` | Match |
| Invalid border | 1 px `#DC2626` | 1 px `#DC2626` | Match |
| Error row | 18 px alert + 14 Medium red message | same | Match |
| Primary button | 358 × 54, radius 12, 16 SemiBold white | 358 × 54 | Match after correction |
| “Forgot password?” | 14 SemiBold `#2563EB`, centred under the button | same | Match |
| Error message | “Invalid username or password.” | “Invalid email or password.” | Wording deviation |
| Field label | “Username or Email” | “Email address” | Label deviation |
| Password after failure | drawn retained | cleared | Deliberate deviation |
| Vertical placement | title glyph 219, button top 554 | title glyph ≈193, button top 543 | ≈26 px higher; button within 11 px |

**Why the deviations exist**

- Supabase email/password auth accepts an email. Accepting a username would
  require resolving `user_account.username` for an unauthenticated visitor —
  a schema/function/RLS change that Phase 1.5 is forbidden to make.
- The generic credential message is kept; only the word “username” changes to
  “email” so it matches the field.
- The password is not returned to the client after a failed attempt. React 19
  also resets uncontrolled fields after a form action, so the action now
  restores the submitted email while leaving the password empty.

**Status bar:** A01 includes the device status bar (27–38.5 px). It is operating
system chrome, not application UI, so it is not drawn. This is the main reason
the implementation sits higher on the page.

---

## 2. A02 — Access Recovery

### Reference

![A02 reference](../../design-reference/figma/screenshots/a02-access-recovery.png)

### Implementation

![A02 implementation](screenshots/a02-access-recovery.png)

### Findings

| Item | Reference | Implementation | Result |
| --- | --- | --- | --- |
| Header | back chevron + centred 24 Bold title | same, 44 px back target | Match |
| Subtitle | “Recover access to your account.”, 14 Regular, left aligned | same | Match |
| Field label | “Account Email”, 14 Medium | same | Match |
| Field | 48 px, radius 12, white, 1 px `#E2E8F0`, placeholder `name@example.com` | same | Match |
| Hint | “Enter the email associated with your account.” below the field | same | Match |
| Button | “Continue”, 358 × 54, radius 12 | same | Match |
| Vertical placement | title glyph 59.5; field 193–240.5; button 289–342.5 | title ≈16 px higher; form ≈25–30 px higher | Status-bar offset |

**States not in the design:** A02 draws only the input state. The submitted
state is not drawn, so a minimal confirmation panel was proposed from the
approved language: `#F0FDF4` success tint, green circled check, 16 SemiBold
heading, 14 body, and a 54 px secondary “Back to sign in” button. It is
documented here rather than presented as a Figma screen.

**Recovery status:** the form calls
`supabase.auth.resetPasswordForEmail(email)`. No recovery email was sent during
verification and delivery has not been observed, so password recovery is **not**
claimed to work end to end. No “choose a new password” screen exists in the
Figma file and none was invented; the recovery link targets the Supabase
project's configured Site URL.

---

## 3. D01 — Dashboard

### Reference

![D01 reference](../../design-reference/figma/screenshots/d01-dashboard.png)

### Implementation — Owner

![D01 implementation owner](screenshots/d01-dashboard-owner.png)

### Findings

| Item | Reference | Implementation | Result |
| --- | --- | --- | --- |
| Header | “Good morning” 24 Bold + one-line subtitle + right pill | same structure; pill shows the role | Content substitution |
| Attention | heading + warning card with icon, title, line, “View” | same geometry; honest empty copy | Structure matches |
| Inventory | heading + two metric cards | same geometry; “—” placeholders | Structure matches |
| Today's Sales | heading + summary card with amount and transactions row | same geometry; “—” and “No transactions recorded yet” | Structure matches |
| Quick Actions | heading + 72 px tiles (New Sale filled, Add Stock / Inventory Count outlined) | same; filtered by permission | Structure matches |
| Section order | Attention → Inventory → Today's Sales → Quick Actions | same | Match |
| Card heights | 73.5 / 111.5 / 117.5 px | 76 / 116 / 114 px | Within 5 px |
| Bottom navigation | 80 px, five tabs | 80 px, five tabs | Match |
| Total height | 844 px | 844 px (`scrollHeight`), no page scroll | Match |
| Top placement | title glyph 63 (below 44 px status bar) | title box 28 | ≈35 px higher (status bar omitted) |

**Content substitutions and why**

| Drawn in D01 | Implemented | Reason |
| --- | --- | --- |
| Green “✓ Sync Complete” chip | Neutral role chip (32 px pill, `#F1F5F9`) | Offline sync does not exist; a sync state would be fabricated |
| “42” current products, “5” low stock | Muted “—” | No inventory module or data; no invented counts |
| Amber “Low Stock” pill | Neutral “Phase 2” chip | No stock data exists to classify |
| “₱12,450” and “8 transactions” | “—” and “No transactions recorded yet” | No POS module; no invented sales |
| All three quick actions for every role | Role-permitted subset | The dashboard may only offer actions the role may perform |

The row of three quick actions is preserved for Owner and Manager. Inventory
Staff see Add Stock and Inventory Count; Cashier sees New Sale. This is a
deliberate consequence of the approved permission matrix, not missing UI.

### Role variants

| Role | Dashboard file | Quick Actions |
| --- | --- | --- |
| Owner | `d01-dashboard-owner.png` | New Sale, Add Stock, Inventory Count |
| Manager | verified in the browser regression run | all three (same permissions as Owner) |
| Cashier | `d01-dashboard-cashier.png` | New Sale |
| Inventory Staff | `d01-dashboard-inventory-staff.png` | Add Stock, Inventory Count |

---

## 4. Navigation and shared components

### Reference — bottom navigation (D01)

The navigation is the same five-tab component on all 19 screens in the file.
Reference geometry: 390 × 80, 1 px top border, 24 px icons, 10 Medium labels,
active tab in `#2563EB`, inactive in `#64748B`.

### Implementation

![Dashboard with five-tab navigation](screenshots/d01-dashboard-owner.png)

| Item | Reference | Implementation | Result |
| --- | --- | --- | --- |
| Tabs | Dashboard · Inventory · POS · Reports · More | same, same order | Match |
| Visibility | same five for every screen | same five for every role | Match |
| Height | 80 px | 80 px | Match |
| Icons | exported vectors, 24 px | same vectors, 24 px, `currentColor` | Match (paint re-bound) |
| Labels | 10 Medium | 10 px Medium | Match |
| Active state | `#2563EB` icon + label | same, plus `aria-current="page"` | Match |
| Inactive state | `#64748B` | same | Match |
| Card border | 1 px `#E2E8F0`, radius 12, no shadow | same | Match |
| Chip | 26–32 px pill, radius 999 | same | Match |

**Icon paint:** the exported SVGs bake one state's colour into each stroke (for
example the active blue of the dashboard tab) and include an opaque background
rectangle. The React components reuse the exact paths, view boxes and stroke
widths but bind the paint to `currentColor` and drop the background rectangle, so
one vector can render both the active and inactive token colours. This is the
only change to the exported assets; the originals in `design-reference/` are
untouched. The dashboard's package icon keeps its literal teal `#0F766E`, which
is not a `sw/*` token.

### Access restriction — proposed treatment

The Figma file contains no access-denied screen or component. The implemented
treatment uses only approved primitives: a white card with a 12 px radius and
1 px border, a 44 px tinted icon tile, an 18 SemiBold title, 14 body copy, and a
full-width 54 px primary button back to the Dashboard. The five tabs stay
visible and the blocked tab remains highlighted.

![Reports restriction for Cashier](screenshots/access-restricted-reports-cashier.png)

![POS restriction for Inventory Staff](screenshots/access-restricted-pos-inventory-staff.png)

### More — account and settings

M01/M07 provide the More header, the account card (initials avatar, name, role,
green “Active” check) and a red-outlined sign-out action. The management entries
drawn in M01 are not implemented as modules, so a single “Planned for Phase 2”
notice replaces them rather than dead links.

![More](screenshots/more-cashier.png)

---

## 5. Corrections made during this review

1. Field height corrected from the documented 44 px to the measured 48 px.
2. Auth primary button corrected from 48 px to the measured 54 px.
3. Quick action tiles corrected from 64 px to the measured 72 px.
4. Label-to-field gap reduced to 4 px to match A01/A02.
5. “Forgot password?” spacing increased to match A01.
6. Failed sign-in retains the submitted email instead of clearing both fields.
7. Receipt icon constrained to 16 px so it no longer fills the sales card.
8. Navigation reduced from 81 px to 80 px so the last quick action's border and
   radius are not clipped.
9. Dashboard rebalanced to fit 844 px with no page scroll, as the frame does.

## 6. Remaining deviations (summary)

| Deviation | Classification |
| --- | --- |
| Device status bar omitted; top content ≈30 px higher | Unavoidable for a web app |
| Login accepts email only | Backend change required; out of scope |
| Error wording says “email”, not “username” | Consequence of the above |
| Password not retained after failure | Deliberate security choice |
| Sync chip replaced by role chip | No sync feature exists |
| Dashboard figures are placeholders | No business modules yet |
| Low-stock pill replaced by Phase 2 chip | No stock data to classify |
| Quick actions filtered by role | Permission model |
| Recovery confirmation state invented minimally | Not drawn in Figma; documented |
| Password reset delivery unverified | No mailbox/provider test possible |
| Desktop is a centred mobile column | No desktop design exists in Figma |
