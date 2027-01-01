import { succeeded, type Result } from '../../core/result';
import { levelReached } from '../../engine/render/level/choice';
import type { FrameReading } from '../../engine/render/level/world';
import { plugViewForm } from '../../engine/render/views/view-forms.dev';
import { requestedView, type UnknownView } from '../../engine/render/views/view-choice.dev';
import { views, type View } from '../../engine/render/views/debug/views.dev';
import type { ViewCard } from '../../session/plug/contract';

const plugOwner = (v: ViewCard) => v.id.split('/')[0] ?? '';
export const plugWaits = (v: ViewCard) => plugViewForm(plugOwner(v), v)?.waits;
export const plugDrawsOnBare = (v: ViewCard) => !plugWaits(v);
export const plugNotInYet = (v: ViewCard) => `${v.label}: not in yet. It waits for ${plugWaits(v)}`;
export function plugViewNeeds(
  view: Pick<ViewCard, 'id'> & { readonly system: { readonly world?: { readonly under?: readonly (string | { readonly level: string })[] } } },
  reading?: Pick<FrameReading, 'chosen' | 'reached'>,
): string | undefined {
  const parents = view.system.world?.under?.map(parent => typeof parent === 'string' ? parent : parent.level);
  if (!parents?.length) return undefined;
  if (parents.some(level => levelReached(reading, level))) return undefined;
  return `${view.id} needs ${parents.join(' or ')} in view first`;
}

export const drawsOnBare = (v: View) => !v.onBare?.waits;
export const labelOnBare = (v: View) => v.onBare?.label ?? v.label;
export const sentenceOnBare = (v: View) => v.onBare?.sentence ?? v.sentence;
export const scaleOnBare = (v: View) => v.onBare?.scale ?? v.scale;

export const notInYet = (v: View) => `${labelOnBare(v)}: not in yet. It waits for ${v.onBare?.waits}`;
export const viewCards = (plugged: readonly ViewCard[]) => [
  ...views.filter(drawsOnBare).map(v => ({ id: v.id, label: labelOnBare(v), sentence: sentenceOnBare(v), scale: scaleOnBare(v) })),
  ...plugged.filter(plugDrawsOnBare).map(({ id, label, sentence, scale }) => ({ id, label, sentence, scale })),
];

export interface ViewOption { id: string; label: string; drawn: boolean; words: string; beside?: true }
const option = (v: View): ViewOption => {
  const drawn = drawsOnBare(v);
  return { id: v.id, label: drawn ? labelOnBare(v) : v.label + ': not in yet', drawn,
    ...v.onBare?.look && { beside: true as const },
    words: [v.id, labelOnBare(v), sentenceOnBare(v), ...v.aliases ?? [], v.onBare?.waits ?? ''].join(' ').toLowerCase() };
};
const plugOption = (v: ViewCard): ViewOption => {
  const waiting = plugWaits(v);
  return { id: v.id, label: waiting ? v.label + ': not in yet' : v.label, drawn: !waiting,
    words: [v.id, v.label, v.sentence, ...v.aliases ?? [], waiting ?? ''].join(' ').toLowerCase() };
};
export function viewOptions(plugged: readonly ViewCard[] = []): ViewOption[] {
  return [...views.map(option), ...plugged.map(plugOption)]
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
