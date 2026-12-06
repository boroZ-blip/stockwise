-- =============================================================================
-- Stockwise — M2 product management, Phase C (privilege revokes)
--
-- Apply ONLY after the Phase B application deployment (RPC read path +
-- RPC write flows) is verified live. This migration closes the direct table
-- write/read paths now that the app only uses the RPCs.
--
-- Rollback is a forward fix, never a restore of these grants (M2.2 §4.2).
-- =============================================================================

-- Step 2: revoke direct writes to public.product.
revoke insert, update on public.product from authenticated;

-- Step 3: drop obsolete write policies (no client write path depends on them).
drop policy if exists product_insert_managers on public.product;
drop policy if exists product_update_managers on public.product;

-- Step 1 (post-cutover): revoke direct product SELECT.
-- The app reads via list_products()/get_product() only. Verify the post-C
-- denial matrix (SELECT * / cost / low_stock_level / supplier / selling_price
-- as each role -> 42501) immediately after any push.
revoke select on public.product from authenticated, anon;
