import { GLYPHS } from '../../engine/render/glyphs/dots';

export function pictureMode(query: URLSearchParams) {
  return { uncapped: query.get('uncapped') === '1', font: GLYPHS };
}
