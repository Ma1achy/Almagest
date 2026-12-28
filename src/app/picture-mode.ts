import { GLYPHS } from '../engine/render/drawing/dots';

export function pictureMode(query: URLSearchParams) {
  return { uncapped: query.get('uncapped') === '1', font: GLYPHS };
}
