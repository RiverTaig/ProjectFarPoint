# Voyager seasons by hemisphere

The small icon next to Voyager (including Voyager Progress) shows winter in blue, spring in pink/green, summer in yellow, and fall in orange. Icons have season labels for screen readers and tooltips. Far Point Trail does not get a season icon. The icon uses the first GPS point of the actual activity, not the simulated progress location. It is omitted when a date or usable location is unavailable.

The existing UTC date cutoffs are retained: spring March 22 through June 20, summer June 21 through September 21, fall September 22 through December 20, and winter otherwise. South of latitude zero, winter/summer and spring/fall are reversed. January and February in New Zealand therefore count as summer. Latitude zero uses northern seasons.

## Apply database change

Run the complete `supabase/migrations/20261128130000_hemisphere_aware_voyager_seasons.sql` file in Supabase SQL Editor, then refresh the app. It adds a geometry-aware season helper, updates Voyager overlap-credit calculations and offline backdated-report recalculation, and recalculates existing active Voyager distance credit. Descriptions, images, IDs, full geometry, and Far Point Trail credit are preserved. Existing RPC signatures and offline permissions are retained. The migration is safe to rerun.

No Edge Function changes or new secrets are required. The updated frontend can run before the SQL, but distance credit will keep using the old rule until the SQL is applied. Publish the frontend normally for the hosted website.

## Validation

`node --experimental-strip-types --test scripts/test-activity-seasons.mjs` checks northern/southern boundaries, NZ January/February, UTC consistency, and missing data.

The existing `scripts/test-offline-database.mjs` now includes the season migration and checks frontend/SQL parity, southern repeated-track credit, near-equator overlap across hemispheres, and migration replay, along with the full offline/trail/image regression suite. It runs against isolated PostgreSQL/PostGIS, using `PFP_SQL_TEST_MODULE_ROOT` for its temporary test dependencies as described in the script.

The migration was validated locally and has not been applied to remote Supabase.
