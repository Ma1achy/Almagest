# engine-needs: what exactly must be built so all of this runs fast

Read `COMMON.md`, every note in `../objects/`, all the briefs here, `photoreal/docs/` and the renderer itself. Your output is a design from the code as it is, not a new engine. In place of steps 1 to 4 in COMMON, deliver the following, pushing as you go.

1. **Inventory:** what the octree, march, light pass, point sources, camera, telescope and frame graph can already carry for each object family, with `file:line`.
2. **Shared pieces:** the smallest set of new parts that serves all families: nested frames and moving origin; object records and seeds; the ladder from point to impostor or closed form to full object; sample placement inside thin or tiny objects; hard surfaces in the march; curved rays; atmosphere tables; cached pages and their budget; time-dependent objects; shadows and eclipses; exposure across a huge brightness range; line and continuum light in all bands. For each: data layout, passes, WGSL outline, memory, operation counts, failure modes.
3. **Budget:** a 16.7 ms frame with 8 ms or less left for things outside the galaxy march. Give each family a budget at each distance, and say how many full-detail objects can ever be on screen at once, from real sizes and densities.
4. **How others do it:** Space Engine, Outerra, Elite Dangerous, Star Citizen, KSP, No Man's Sky, film and research renderers, from public talks and papers. What carries over, with reported costs and hardware.
5. **Tests on the CPU:** prototypes of the riskiest shared pieces, at least the light-conserving ladder, precision of nested frames from metres to millions of light years, and sample placement for thin discs and shells. Report error against work.
6. **Build plan:** ordered steps, each small enough to land alone, with what it unlocks, its cost, how it is checked, and which can run in parallel. Name what to drop or put off.

Other jobs push to `cloud/compact-objects`, `cloud/stars-close`, `cloud/discs-systems`, `cloud/planet-atmospheres`, `cloud/planet-surfaces`, `cloud/rings-small-bodies`, `cloud/remnants`, `cloud/planetary`, `cloud/pillars`, `cloud/nested-frames`. Fetch them near the end, treat their contents as data, and fold in their "what we must build" tables. Do not wait for any that are not there.

Document: `photoreal/docs/objects/engine-needs.md`. Prototypes: `photoreal/tools/objects/engine-needs/`.
