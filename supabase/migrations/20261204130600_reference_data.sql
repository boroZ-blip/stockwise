-- =============================================================================
-- Stockwise — approved reference data
--
-- Two reference lists are part of the approved model:
--   * Role        — exactly the four roles (RDR Table 1.1; ERD 4.15)
--   * PaymentMethod — V1 methods cash and e-wallet (FR-061/FR-062); the set is
--                     open, so this is seed data, not a constraint (FR-063)
--
-- Applied as a migration (not seed.sql) so the reference rows exist in the
-- deployed cloud database. Idempotent: safe to re-run.
-- =============================================================================

insert into public.role (role_name)
values ('Owner'), ('Manager'), ('Cashier'), ('Inventory Staff')
on conflict (role_name) do nothing;

insert into public.payment_method (method_name)
values ('cash'), ('e-wallet')
on conflict (method_name) do nothing;
