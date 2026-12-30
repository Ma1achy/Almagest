import type { MarkLayer, MarkOverlay, MarkView } from '../../../../core/plugs/views';

export interface MarkSpan {
  readonly group: number;
  readonly first: number;
  readonly count: number;
}

export interface OverlayRows extends MarkOverlay {
  readonly spans: MarkSpan[];
}

export function drawsMarksAt(marks: MarkView, level: string) {
  return marks.levels?.some(name => level === name || level.startsWith(name + '/')) ?? (!marks.channel && !marks.axes && !marks.world);
}

export function drawsMarkLayer(marks: MarkView, layer: MarkLayer) {
  return !marks.layers || marks.layers.includes(layer);
}

export function markSpans(before: ArrayLike<number>, after: readonly number[], owns: (group: number) => boolean) {
  const spans: MarkSpan[] = [];
  for (let group = 0; group < after.length; group++) {
    const first = before[group]!, count = after[group]! - first;
    if (count > 0 && owns(group)) spans.push({ group, first, count });
  }
  return spans;
}

const layers = ['patches', 'lines', 'marks', 'letters'] as const satisfies readonly MarkLayer[];
const hidden = new Set<MarkLayer>();

export class MarkCollection {
  readonly rows: OverlayRows[];
  private readonly byLevel = new Map<string, ReadonlySet<MarkLayer>>();

  constructor(readonly all: boolean, overlays: readonly MarkOverlay[]) {
    this.rows = overlays.map(overlay => ({ ...overlay, spans: [] }));
  }

  layersAt(level: string): ReadonlySet<MarkLayer> | undefined {
    if (this.all) return undefined;
    if (!this.rows.length) return hidden;
    const cached = this.byLevel.get(level);
    if (cached) return cached;
    const selected = new Set(layers.filter(layer => this.rows.some(({ marks }) => drawsMarksAt(marks, level) && drawsMarkLayer(marks, layer))));
    this.byLevel.set(level, selected);
    return selected;
  }

  keep(level: string, before: ArrayLike<number>, after: readonly number[]) {
    for (const overlay of this.rows) if (drawsMarksAt(overlay.marks, level)) this.add(overlay, before, after);
  }

  add(overlay: OverlayRows, before: ArrayLike<number>, after: readonly number[]) {
    for (const span of markSpans(before, after, group => drawsMarkLayer(overlay.marks, layers[group]!))) {
      const last = overlay.spans.at(-1);
      if (last?.group === span.group && last.first + last.count === span.first) {
        overlay.spans[overlay.spans.length - 1] = { ...last, count: last.count + span.count };
      } else overlay.spans.push(span);
    }
  }
}
