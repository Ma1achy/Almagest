import { wishWay } from '../steering';
import { along, len, unit } from '../geometry/vec';
import type { Visitor, Wish } from '../visitor';
import type { Ground } from './triangles';

export function warmAhead(ground: Ground, who: Visitor, wish: Wish): void {
  const way = wishWay(who, wish, unit(who.eye));
  if (!(len(way) > 0)) return;
  const direction = unit(along(who.eye, unit(way), ground.side * ground.cellM));
  ground.warm(direction);
}
