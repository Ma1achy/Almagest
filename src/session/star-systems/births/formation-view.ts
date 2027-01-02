import { drawSystemBirth } from '../../../engine/render/births/draw';
import type { FlatScene } from '../../../engine/render/debug-picture/scene';
import type { OpenWorld, WorldAsk, WorldHost } from '../../../engine/render/level/open-world';
import type { FormationScene } from './dated';
import { orbitFrame } from '../placement';
import { DebrisView } from './debris-view';

function drawFormation(out: FlatScene, scene: FormationScene) {
  const { frame, formation, orbitAxes } = scene;
  if (formation && orbitAxes) drawSystemBirth(out, orbitFrame(frame, orbitAxes), formation);
}

export function formationView(host: Pick<WorldHost, 'take' | 'wake'>): OpenWorld {
  const debris = new DebrisView(host);
  let asked: WorldAsk | undefined;
  return {
    roots: [],
    get late() { return debris.late; },
    get faults() { return debris.faults; },
    levels(ask) {
      const view = ask.request.debug.system;
      asked = view === 'star-systems/formation' || view === 'star-systems/debris' ? ask : undefined;
      if (view === 'star-systems/debris') debris.begin(ask);
      else debris.clear();
      return {};
    },
    drawView(out, view) {
      if (!asked || view !== 'formation' && view !== 'debris') return;
      const { bodies, systems } = asked;
      const draw = view === 'formation' ? (scene: FormationScene) => drawFormation(out, scene) :
        (scene: FormationScene) => debris.draw(out, scene, asked!);
      for (const { scene } of systems?.values() ?? []) draw(scene);
      if (bodies && !systems?.has(bodies.frame.id)) draw(bodies);
    },
  };
}
