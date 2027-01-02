import { succeeded } from '../../core/result';
import { DEFAULT_DEPTH_BAR, MAX_DEPTH_BAR, MIN_DEPTH_BAR } from '../../makers/land/weather/giant/mean';
import { unusable } from '../agent-tools/answer';

export interface WorldView {
  depthBar?: number;
  showCauses: boolean;
  redraw(): void;
}

export function changeWorldView(view: WorldView, [control, value, ...extra]: readonly string[]) {
  if (extra.length || control !== undefined && control !== 'causes' && control !== 'depth')
    return unusable('Use world-view causes on|off or world-view depth BAR');
  if (control === 'causes' && value !== undefined) {
    if (value !== 'on' && value !== 'off') return unusable('Choose causes on or off');
    view.showCauses = value === 'on';
    view.redraw();
  }
  if (control === 'depth' && value !== undefined) {
    const pressure = Number(value);
    if (!(pressure >= MIN_DEPTH_BAR && pressure <= MAX_DEPTH_BAR))
      return unusable(`Give a pressure from ${MIN_DEPTH_BAR} to ${MAX_DEPTH_BAR} bar`);
    view.depthBar = pressure === DEFAULT_DEPTH_BAR ? undefined : pressure;
    view.redraw();
  }
  return succeeded({ showCauses: view.showCauses, depthBar: view.depthBar ?? DEFAULT_DEPTH_BAR });
}
