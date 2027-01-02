import type { Panel, PanelRow } from '../views/view-forms.dev';
import { evaluateBudgetReport, readChipMemory } from './inspect';

export function chipMemoryPanel(view: 'owners' | 'leaks'): Panel {
  const live = readChipMemory();
  if (!live) {
    const { budget } = evaluateBudgetReport();
    const rows: PanelRow[] = [
      { label: 'Meshes', value: budget.meshVertexBytes + budget.meshIndexBytes, unit: 'bytes' },
      { label: 'Instances', value: budget.instanceBytes, unit: 'bytes' },
      { label: 'Bricks', value: budget.brickSlots * budget.brickSlotBytes, unit: 'bytes', note: `${budget.brickSlots} slots` },
      { label: 'Pages', value: budget.pageSlots * budget.pageSlotBytes, unit: 'bytes', note: `${budget.pageSlots} slots` },
      { label: 'Textures', value: budget.textureSlots * budget.textureSlotBytes, unit: 'bytes', note: `${budget.textureSlots} slots` },
    ];
    return {
      rows,
      note: `No live chip store attached yet; showing budget ${budget.totalBytes} bytes (${budget.maxUploadBytesPerFrame} bytes/frame upload limit)`,
    };
  }
  if (view === 'owners') {
    const rows: PanelRow[] = live.owners.map(owner => ({
      label: owner.owner,
      value: owner.bytes,
      unit: 'bytes',
      note: `${owner.entries} entries, pinned ${owner.pinnedBytes} bytes${owner.growthFrames > 0 ? `, growing ${owner.growthFrames} frames` : ''}`,
    }));
    const summary = `${live.totalBytes} / ${live.budgetBytes} bytes (${(live.utilisationShare * 100).toFixed(1)}%), ${live.entries} entries, evictions ${live.evictions}, dedup ${live.dedupHits}`;
    return {
      rows,
      note: rows.length ? summary : `${summary}\nNo owner holds chip allocations on this frame`,
    };
  }
  const rows: PanelRow[] = live.stuck.map(item => ({
    label: `${item.reason}: ${item.owner}${item.key ? ` (${item.key})` : ''}`,
    value: item.bytes,
    unit: 'bytes',
    note: `${item.ageFrames} frames`,
  }));
  return {
    rows,
    note: rows.length
      ? `${live.stuck.length} flagged, peak ${live.peakBytes} bytes`
      : `No stale pins, orphan references or growing holds; peak ${live.peakBytes} bytes`,
  };
}
