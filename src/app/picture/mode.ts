import { PLAIN } from '../../engine/render/camera/default-look';
import { pictureExact, pictureInstrument, pictureMode as lightMode } from '../../engine/render/picture/mode';

export function pictureMode(query: URLSearchParams, development = import.meta.env.DEV) {
  const tools = development || query.get('tools') === '1';
  const name = query.get('view');
  const view = name === 'plain' ? 'light-picture/plain' : name ?? undefined;
  const lightView = view && lightMode(view) === 'light' && (tools || pictureExact(view) || pictureInstrument(view) === PLAIN) ? view : undefined;
  return { uncapped: tools && query.get('uncapped') === '1', lightView };
}
