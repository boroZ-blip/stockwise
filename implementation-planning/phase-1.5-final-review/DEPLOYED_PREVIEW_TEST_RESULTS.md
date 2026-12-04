# Deployed Preview Test Results — Phase 1.5

**Preview URL:** none serving. The only Phase 1.5 deployment attempt was
**blocked** before build (`dpl_4Vqe9fY9usrkiZ8n62UQV6FWc3D7`,
`https://stockwise-mc3ybwidp-boro-z.vercel.app`). That URL returns Vercel's
holding page (`Deployment is building`), not the application, so it is not a
usable preview URL.
**Therefore: no behaviour in this document was verified on a deployed preview.**

The results below were obtained against the **local production build**
(`next build` + `next start`, `127.0.0.1:3100`), which is the same commit that was
submitted for deployment (`fc36233`). They must not be read as deployment
evidence.

---

## 1. Environment

| Item | Value |
| --- | --- |
| Host | Windows, Git Bash |
| Node | 24.15.0 |
| Next.js | 16.5.0 |
| Browser | Chrome 158 headless, CDP, DPR 1, scrollbars hidden |
| Viewports | **390 × 844** and **1280 × 900** |
| Data | Stockwise Cloud Supabase project `jeqjkmeqailzmqngqqln` |
| Accounts | `manager@`, `cashier@`, `inventory@`, `owner@stockwise.test` (seeded test accounts) |
| Server | `npm start -- -p 3100` (production build of `fc36233`) |

## 2. Results

| # | Behaviour | Preview result | Local result | Evidence |
| --- | --- | --- | --- | --- |
| 1 | Login page renders | NOT VERIFIED — no preview | PASS | `local-login-390x844.png` |
| 2 | Access recovery page renders | NOT VERIFIED — no preview | PASS | `local-access-recovery-390x844.png` |
| 3 | Anonymous `/dashboard` redirects to `/login` | NOT VERIFIED — no preview | PASS | DOM check |
| 4 | Anonymous `/pos` keeps `?next=%2Fpos` | NOT VERIFIED — no preview | PASS | DOM check |
| 5 | Sign-in as Manager reaches Dashboard | NOT VERIFIED — no preview | PASS | `local-dashboard-manager-390x844.png` |
| 6 | Sign-out from More returns to Login | NOT VERIFIED — no preview | PASS | DOM check |
| 7 | Five tabs visible for every signed-in role | NOT VERIFIED — no preview | PASS (Manager, Cashier, Inventory Staff, Owner) | screenshots |
| 8 | Cashier sees restriction on `/reports` | NOT VERIFIED — no preview | PASS | `local-reports-restricted-cashier-390x844.png` |
| 9 | Inventory Staff sees restriction on `/pos` | NOT VERIFIED — no preview | PASS | `local-pos-restricted-inventory-staff-390x844.png` |
| 10 | Restriction shows no restricted data and a way back | NOT VERIFIED — no preview | PASS | body-text scan + back link |
| 11 | Direct URL access stays protected for every section | NOT VERIFIED — no preview | PASS | `/inventory`, `/pos`, `/reports`, `/more` |
| 12 | Role-filtered quick actions (3 / 1 / 2) | NOT VERIFIED — no preview | PASS | DOM count |
| 13 | No fabricated metrics on Dashboard | NOT VERIFIED — no preview | PASS (`—` × 3) | `local-dashboard-manager-390x844.png` |
| 14 | Mobile layout at 390 × 844, no horizontal overflow | NOT VERIFIED — no preview | PASS (all six screens) | `scrollWidth === innerWidth` |
| 15 | Dashboard fits 844 px without page scroll | NOT VERIFIED — no preview | PASS (`scrollHeight 844`) | DOM check |
| 16 | Desktop layout at 1280 × 900 | NOT VERIFIED — no preview | PASS (390 column, content 388) | `local-dashboard-owner-1280x900.png` |
| 17 | No runtime/asset errors | NOT VERIFIED — no preview | PASS (no error overlay or failed navigation; not a console-log audit) | CDP run |
| 18 | Preview Supabase environment is correct | NOT VERIFIED — deployment blocked | n/a | — |

Total: **40/40 local assertions passed**, 0 failed. Ten screenshots were saved.

## 3. Unverified behaviours and why

| Behaviour | Reason |
| --- | --- |
| Any check on the preview URL | No deployment exists; Vercel blocked it (`TEAM_ACCESS_REQUIRED`) |
| Whether the preview carries the correct Supabase URL/anon key | The deployment never started; env values are write-only in the CLI |
| Preview sign-in / cookie handling behind the Vercel domain | Requires a serving deployment |
| Password-recovery email delivery and set-password flow | No email was sent; no set-password screen exists in the design reference. Supabase mail is not confirmed |
| RLS behaviour on the deployed data path | No schema, policy or seed change was made in this task and no new query path was added; RLS was not re-exercised |
| Node.js 26.x runtime on Vercel | Build never ran |

## 4. Evidence index

All paths are relative to `implementation-planning/phase-1.5-final-review/`:

- `screenshots/local-login-390x844.png`
- `screenshots/local-login-1280x900.png`
- `screenshots/local-access-recovery-390x844.png`
- `screenshots/local-dashboard-manager-390x844.png`
- `screenshots/local-dashboard-owner-1280x900.png`
- `screenshots/local-reports-planned-manager-390x844.png`
- `screenshots/local-reports-owner-1280x900.png`
- `screenshots/local-reports-restricted-cashier-390x844.png`
- `screenshots/local-pos-restricted-inventory-staff-390x844.png`
- `screenshots/local-inventory-planned-390x844.png`

Earlier pre-checkpoint captures remain in `implementation-planning/phase-1.5/screenshots/`.
