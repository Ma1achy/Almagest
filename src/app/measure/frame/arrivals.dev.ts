import type { BareMessage } from '../../../engine/render/frame/choice';
import type { News } from '../../../session/things/held-ground';

export function arrivals(data: BareMessage, tiles: string[]) {
  if ('wake' in data && data.news) {
    for (const { name } of (data.news as News).pages ?? []) {
      tiles.push('ground ' + [name.face, name.level, name.i, name.j].join('/'));
    }
  }
  if ('web' in data && data.web?.spans) {
    const slots = data.web.spans;
    for (let i = 0; i < slots.length; i += 2) tiles.push('web slot ' + slots[i] + ', ' + slots[i + 1] + ' marks');
  }
}
