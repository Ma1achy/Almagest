import { plugCards } from '../../core/plugs/cards';
import { attempt, failed, succeeded, type Result } from '../../core/result';
import type { VerbFault } from '../plug/contract';
import type { AgentRequest } from '../agent-tools/visit';
import { plugViewForm } from '../../engine/render/views/view-forms.dev';
import { views, type View } from '../../engine/render/views/debug/views.dev';

function describe({ id, label, sentence, scale, onBare }: View) {
  return {
    id, label: onBare?.label ?? label, sentence: onBare?.sentence ?? sentence, scale: onBare?.scale ?? scale,
    ...onBare?.look && { unit: onBare.look.unit },
    ...onBare?.waits && { status: 'not in yet', waits: onBare.waits, unit: onBare.unit },
  };
}

export function surfaceReadings() {
  return succeeded(views.filter(({ onBare }) => onBare?.unit || onBare?.look?.what === 'shape' ||
    onBare?.look?.what === 'matter' || onBare?.look?.item === 'surface-level').map(describe));
}

export function availableViews() {
  const listed = views.filter(view => !view.onBare?.waits).map(describe);
  const other = plugCards.flatMap(plug => (plug.views ?? []).filter(view => view.order === undefined && !plugViewForm(plug.id, view)?.waits).map(view => ({
    id: plug.id + '/' + view.id, label: view.label, sentence: view.sentence,
    scale: Array.isArray(view.scale) ? view.scale.join(', ') : view.scale ?? '',
  })));
  return succeeded([...listed, ...other]);
}

export function frameReading({ agent }: AgentRequest): Result<unknown, VerbFault> {
  if (!agent) return failed({ kind: 'part-not-in-yet', what: 'frame readings on this visit' });
  return attempt(() => agent.read('frame'), why => ({ kind: 'usage', say: 'Could not read the frame. ' + String(why) } as const));
}
