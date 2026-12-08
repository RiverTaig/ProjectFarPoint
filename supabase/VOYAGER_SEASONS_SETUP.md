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

## Activity overlap preview

Apply `supabase/migrations/20261207120000_voyager_overlap_preview.sql` before deploying the overlap-preview frontend. This adds a read-only RPC using existing activity read permissions; it does not recalculate or update saved credit.

Selecting a Voyager activity with less made good than its total distance highlights excluded sections in orange on the 3D globe. The preview uses full stored geometry and the current calculator's 15-meter buffer, season, sport, chronology, and source exclusions. The map's base route may use simplified geometry. If current calculated credit differs from saved credit by more than 0.002 km, the legend reports both values. Missing geometry, unavailable RPCs, and activity types earning Extra Credit receive explanatory messages.

Run `node scripts/test-voyager-overlap.mjs` with the temporary PostGIS test dependencies described above to check partial/full overlap, later-activity exclusion, season changes, and sport exclusions.

## Ignore short Voyager crossings

Apply `20261207140000_voyager_minimum_overlap.sql` after the preview migration. It retains credit for each connected overlap section shorter than 50 meters while keeping the 15-meter proximity buffer. Separate short crossings are measured individually; adjacent geometry pieces are merged before measuring. Genuine repeats shorter than 50 meters also retain credit. Far Point Trail rules are unchanged.

The shared `pfp_voyager_excluded_geometry` helper supplies both the calculator and preview, avoiding duplicate buffer calculations per preview. This migration also recalculates saved credit for active Voyager activities eligible for direct credit. The automatic Extra Credit ledger reflects those updated values. Future imports and backdated recalculations use the same rule. Replay is safe.

The existing overlap regression script checks street crossings, longer repeats with dense GPS vertices, calculator/preview parity, and saved-credit recalculation.

## Direction-aware Voyager credit

Apply `20261207160000_voyager_directional_overlap.sql` after the minimum-overlap migration. It recalculates active eligible Voyager activities and updates both the calculator and preview. Opposite-direction traversals retain credit unless an earlier eligible route also traveled in that direction. The 15-meter proximity and 50-meter connected-overlap minimum remain; Far Point Trail is unchanged.

The analysis first removes roughly meter-scale GPS detail (0.00001 degrees), then groups nearby earlier GPS segments into 16 heading buckets, then builds exclusion buffers for matching headings (up to two buckets apart). This approximates a 45-degree heading tolerance without a segment-by-segment Cartesian comparison. Boundary quantization allows actual heading differences up to approximately 67.5 degrees; opposite headings never match. It measures overlap intervals along the ordered new track, so out-and-back traversals retain separate credit even when their coordinates coincide. Short overlaps are filtered by continuous traveled distance, independent of GPS vertex spacing.

`node scripts/test-voyager-overlap.mjs` covers reversed routes, same-direction repeats, both directions previously traveled, out-and-back credit, crossings, dense vertices, seasons, and saved-credit/preview parity.

## Full-credit precision

Apply `20261207180000_voyager_credit_precision.sql` after the directional migration. Previously, full credit rounded 6.8445 km to 6.845 km before the UI rounded both fields to two decimals, displaying total 6.84 versus made good 6.85. Full credit now retains the source distance precision. Partial credit still rounds to three decimals but cannot exceed the source total; the calculator and preview share the same immutable numeric helper. This adds no spatial-analysis work.

The migration recalculates active eligible Voyager activities and writes only changed credit values. The overlap regression script covers the reported double-rounding case, fractional/zero/very short distances, bounds, and migration replay.
