import { selectedView } from '../engine/view-choice';
import type { PageEngine as Engine } from './page-engine';

export function answerPlace(e: Engine) {
  const s=e.session, where=e.whereabouts();
  const source=typeof __ALMAGEST_BUILD_SOURCE__==='object' ? __ALMAGEST_BUILD_SOURCE__ : undefined;
  const build=source?.mode==='build' ? 'published '+__ALMAGEST_VERSION__+' '+(source.commit ?? 'unknown')+(source.dirty?' dirty':'') : 'local '+__ALMAGEST_VERSION__;
  return {address:e.history.hash(),frame:where.frame,moment:where.seconds,build,
    settings:{scene:s.activeScenario.id,universe:e.universe,seed:s.params.seed,view:selectedView(s),bands:s.obs.bandIds,
      widthPx:s.camera.width,heightPx:s.camera.height,causes:e.common}};
}
