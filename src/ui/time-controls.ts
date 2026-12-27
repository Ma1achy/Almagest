import { MERGER_DEFAULT_MTIME, MERGER_MAX_MTIME } from '../makers/galaxy/sim/merger-sim';
import type { PageSession as RendererSession } from '../session/page-session';
import { seekScene } from '../session/scene-time';
import type { Settings } from './schema';

type Add = (id: string, label: string, settings: Settings) => void;
export function timeControls(s: RendererSession, parameter: (id: 'mTime', label: string, settings: Settings) => void, add: Add) {
  const timeline = () => s.hasTimeline() && (!!s.params.mergerActive || !!s.obs.enableLensedSource);
  parameter('mTime', 'Time', {
    range: [0, MERGER_MAX_MTIME, .05], help: 'The encounter repeats after the last stage.',
    visibleWhen: timeline, write: value => seekScene(s, 'mTime', Number(value)),
  });
  add('play', 'Play', {
    visibleWhen: () => timeline() || s.hasTimeline() && !s.obs.enableLensedSource,
    caption: () => s.timelinePlaying ? 'Pause' : 'Play',
    action: () => { s.timelinePlaying = !s.timelinePlaying; },
  });
  add('resetTime', 'Reset', {
    visibleWhen: timeline,
    action: () => seekScene(s, 'mTime', s.activeScenario.params.mTime ?? MERGER_DEFAULT_MTIME),
  });
}
