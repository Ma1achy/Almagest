import type { Episode } from './index';
import type { World } from './world';

export function seaEpisodes(world: Pick<World, 'formerSeas'>, ageYears: number): Episode[] {
  const episodes: Episode[] = [];
  for (const sea of world.formerSeas ?? []) {
    const years = Math.min(ageYears, sea.fromYearsAgo) - sea.toYearsAgo;
    if (years <= 0) continue;
    const then = { ...sea.weather, life: 0 };
    episodes.push({ process: 'rot', years, then }, { process: 'run', years, then }, { process: 'settle', years, then });
  }
  return episodes;
}
