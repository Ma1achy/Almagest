export function shotFlags({ date, lensDeg, eye }, requested = {}) {
  const recorded = {
    ...(requested.at === undefined && requested.ticks === undefined) && { [typeof date === 'string' ? 'ticks' : 'at']: date },
    lens: lensDeg,
    distance: eye.distanceM,
    height: eye.heightM,
    aim: eye.aimDeg?.join(','),
    spot: eye.spotDeg?.join(','),
    stand: eye.standKpc?.join(','),
  };
  return { ...Object.fromEntries(Object.entries(recorded).filter(([, value]) => value != null)
    .map(([name, value]) => [name, String(value)])), ...requested };
}
