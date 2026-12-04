-- =============================================================================
-- Stockwise — table privileges for product maintenance
--
-- The RLS policies product_insert_managers / product_update_managers already
-- permit Owner, Manager and Inventory Staff to create and update product rows
-- (FR-013, FR-015), but the initial privilege grant only covered SELECT, so
-- PostgREST rejected the write with "permission denied for table product"
-- before RLS was even consulted. RLS remains the authority; this restores the
-- intended grant. Price/cost changes are still blocked by
-- product_price_change_guard for anyone without Owner/Manager authorization.
-- =============================================================================

grant insert, update on public.product to authenticated;

-- Identity-generated identifiers need sequence usage for INSERT.
grant usage, select on all sequences in schema public to authenticated;
