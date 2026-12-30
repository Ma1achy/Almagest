import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { resolvedIn, suffixPlaces } from './suffixes.mjs';

it.each([
  ['src/ui/agent/frames/data.gpu.ts', 'src/ui/agent/frames/values.dev.ts'],
  ['src/kinds/cosmos/primordial/background/first-light-pass.gpu.ts', 'src/kinds/cosmos/primordial/background/pieces.ts'],
  ['src/kinds/cosmos/birth-disc/belts/field.gpu.ts', 'src/kinds/cosmos/birth-disc/belts/rows.ts'],
  ['src/kinds/land/weather/columns/maps.gpu.ts', 'src/kinds/land/weather/columns/windows.ts'],
  ['src/kinds/land/weather/columns/pass.gpu.ts', 'src/kinds/land/weather/columns/pages.ts'],
  ['src/kinds/cosmos/star/corona/nova-shell.gpu.ts', 'src/kinds/cosmos/star/corona/shell.ts'],
  ['src/engine/render/debug-picture/pass.gpu.ts', 'src/engine/render/debug-picture/draws.ts'],
  ['src/kinds/land/weather/march/dome/maker.gpu.ts', 'src/kinds/land/weather/march/dome/tiles.ts'],
  ['src/engine/render/nebulae/edge/map.gpu.ts', 'src/engine/render/nebulae/edge/planes.ts'],
  ['src/engine/run/jobs/build.gpu.ts', 'src/engine/run/things/kind.ts'],
  ['src/engine/render/film/pass.gpu.ts', 'src/engine/render/film/exposure.ts'],
  ['src/engine/render/volume/gas/profile.gpu.ts', 'src/makers/cosmos/galaxy/generator/gas/inputs.ts'],
  ['src/engine/render/volume/gas/dust.gpu.ts', 'src/makers/cosmos/galaxy/physics/dust/gas/grid/inputs.ts'],
  ['src/engine/render/gpu/context.gpu.ts', 'src/engine/render/gpu/recovery/state.ts'],
  ['src/engine/render/gpu/request.gpu.ts', 'src/engine/render/gpu/memory/plan.ts'],
  ['src/kinds/land/planet/land/ground/close.gpu.ts', 'src/kinds/land/planet/land/placement.ts'],
  ['src/engine/render/film/halation/pass.gpu.ts', 'src/engine/render/film/halation/taps.ts'],
  ['src/engine/render/drawn/key/pass.gpu.ts', 'src/engine/render/drawn/key/shader.ts'],
  ['src/kinds/land/weather/march/toward.gpu.ts', 'src/kinds/land/weather/march/fill.ts'],
  ['src/engine/render/drawn/marks/things.gpu.ts', 'src/engine/render/drawn/marks/shader.ts'],
  ['src/engine/render/gpu/memory/submit-budget.gpu.ts', 'src/engine/render/gpu/memory/march.ts'],
  ['src/engine/render/gpu/memory/tracker.gpu.ts', 'src/engine/render/gpu/memory/size.ts'],
  ['src/engine/render/points/stellar/groups.gpu.ts', 'src/makers/cosmos/galaxy/subsystems/near/stars.ts'],
  ['src/engine/render/nebulae/net/map.gpu.ts', 'src/engine/render/nebulae/net/channels.ts'],
  ['src/engine/render/drawn/paint/oil.gpu.ts', 'src/engine/render/drawn/marks/coats.ts'],
  ['src/engine/render/drawn/paint/pencil.gpu.ts', 'src/engine/render/drawn/marks/paths.ts'],
  ['src/engine/render/drawn/paint/stage.gpu.ts', 'src/engine/render/drawn/records.ts'],
  ['src/engine/render/drawn/paint/wash.gpu.ts', 'src/engine/render/drawn/marks/wash.ts'],
  ['src/engine/render/nebulae/planetary/make.gpu.ts', 'src/engine/render/nebulae/planetary/grids.ts'],
  ['src/engine/render/volume/scene/stats.gpu.ts', 'src/engine/render/volume/scene/look.ts'],
  ['src/engine/render/camera/senses/pass.gpu.ts', 'src/engine/render/camera/senses/samples.ts'],
  ['src/kinds/cosmos/star/layer.gpu.ts', 'src/kinds/cosmos/star/flares.ts'],
  ['src/engine/render/points/stellar/cluster-frame.gpu.ts', 'src/makers/cosmos/galaxy/subsystems/stars/members.ts'],
  ['src/engine/render/points/stellar/footprint.gpu.ts', 'src/makers/cosmos/galaxy/scene/stellar/projection.ts'],
  ['src/engine/render/volume/tree/pool.gpu.ts', 'src/engine/render/volume/tree/slots.ts'],
  ['src/engine/render/volume/tree/tiles.gpu.ts', 'src/engine/render/volume/tree/stir.ts'],
  ['src/engine/render/light/lens/view/layer.gpu.ts', 'src/engine/render/light/lens/view-rows.ts'],
  ['src/engine/render/volume/carried.gpu.ts', 'src/engine/render/volume/tree/bricks.ts'],
  ['src/engine/render/worlds/tables.gpu.ts', 'src/engine/render/worlds/layers.ts'],
  ['src/kinds/cosmos/birth-disc/made.gpu.ts', 'src/kinds/cosmos/birth-disc/belts/packets.ts'],
])('keeps the device calls of %s out of %s', (device, plain) => {
  const files = new Map([device, plain].map(file => [file.replace('.gpu.ts', '.ts'), readFileSync(file, 'utf8')]));
  const calls = suffixPlaces(files, resolvedIn).filter(row => row.rule === 'gpu');
  expect(calls.map(row => row.file)).toEqual([device.replace('.gpu.ts', '.ts')]);
});
