import { succeeded, type Result } from '../../core/result';
import { requestedView, type UnknownView } from '../../engine/render/views/view-choice.dev';
import { views, type View } from '../../engine/render/views/debug/views.dev';
import type { ViewCard } from '../../session/plug/contract';

export const drawsOnBare = (v: View) => !v.onBare?.waits;
export const labelOnBare = (v: View) => v.onBare?.label ?? v.label;
export const sentenceOnBare = (v: View) => v.onBare?.sentence ?? v.sentence;
export const scaleOnBare = (v: View) => v.onBare?.scale ?? v.scale;

export const notInYet = (v: View) => `${labelOnBare(v)}: not in yet. It waits for ${v.onBare?.waits}`;
export const viewCards = (plugged: readonly ViewCard[]) => [
  ...views.filter(drawsOnBare).map(v => ({ id: v.id, label: labelOnBare(v), sentence: sentenceOnBare(v), scale: scaleOnBare(v) })),
  ...plugged.map(({ id, label, sentence, scale }) => ({ id, label, sentence, scale })),
];

export interface ViewOption { id: string; label: string; drawn: boolean; words: string; beside?: true }
const option = (v: View): ViewOption => {
  const drawn = drawsOnBare(v);
  return { id: v.id, label: drawn ? labelOnBare(v) : v.label + ': not in yet', drawn,
    ...v.onBare?.look && { beside: true as const },
    words: [v.id, labelOnBare(v), sentenceOnBare(v), ...v.aliases ?? [], v.onBare?.waits ?? ''].join(' ').toLowerCase() };
};
export function viewOptions(plugged: readonly ViewCard[] = []): ViewOption[] {
  return [...views.map(option), ...plugged.map(v => ({ id: v.id, label: v.label, drawn: true, words: [v.id, v.label, v.sentence].join(' ').toLowerCase() }))]
    .sort((a, b) => Number(b.drawn) - Number(a.drawn));
}
export function findViews(options: readonly ViewOption[], query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return options.filter(o => words.every(word => o.words.includes(word)));
}

export function bareView(name: string): Result<View | undefined, UnknownView> {
  const view = requestedView(name);
  if (!view.ok) return view;
  return succeeded(drawsOnBare(view.value) ? view.value : undefined);
}
