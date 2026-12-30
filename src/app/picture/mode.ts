import { PLAIN } from '../../engine/render/camera/default-look';
import { pictureExact, pictureInstrument, pictureMode as lightMode } from '../../engine/render/picture/mode';
import { GLYPHS } from '../../engine/render/glyphs/dots';

export function pictureMode(query: URLSearchParams, development = import.meta.env.DEV) {
  const name = query.get('view');
  const view = name === 'plain' ? 'light-picture/plain' : name ?? undefined;
  const lightView = view && lightMode(view) === 'light' && (development || pictureExact(view) || pictureInstrument(view) === PLAIN) ? view : undefined;
  return { uncapped: development && query.get('uncapped') === '1', font: GLYPHS, lightView };
}
