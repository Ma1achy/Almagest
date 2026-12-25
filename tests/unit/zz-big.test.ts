import { it } from 'vitest';
import { LAND_VIEWS } from '../../src/photometric/body/land/views';
import { geoHeights, type GeoWorld } from '../../src/land-makers/geology';
it.each(['orbit-rime','orbit-terra','canyon'])('%s', id => { const v = LAND_VIEWS.find(v => v.id === id)!, w = v.made as GeoWorld, l = Math.hypot(...v.eye), t = performance.now(), h = geoHeights(w, v.eye.map(x => x / l), 1); console.log(id, 'ground', h[0], 'eye over it', l, ((performance.now() - t) / 1e3).toFixed(1), 's; rss MB', process.memoryUsage().rss / 1e6 | 0); }, 1200000);
