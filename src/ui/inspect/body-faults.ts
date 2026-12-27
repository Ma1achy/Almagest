import type { Body } from '../../universe/systems/record';

export type Finding = { severity: 'error' | 'warning' | 'info'; text: string; value: number | string; next: string };
export function bodyFaults(bodies: readonly Body[]) {
  const findings: Finding[] = [], seen = new Set<string>();
  for (const b of bodies) {
    const report = (what: string, value: number) => findings.push({ severity:'error', text:b.id+' has '+what+' ('+value+').',
      value:Number.isFinite(value) ? value : String(value), next:'dump bodies here --fields id,mass,radius,orbit,warmth' });
    if (seen.has(b.id)) report('a repeated body id', 2);
    seen.add(b.id);
    if (!(b.mass>0 && Number.isFinite(b.mass))) report('invalid mass in kg',b.mass);
    if (!(b.radius>0 && Number.isFinite(b.radius))) report('invalid radius in metres',b.radius);
    if (b.orbit) {
      if (!(b.orbit.a>0 && Number.isFinite(b.orbit.a))) report('invalid orbital size in metres',b.orbit.a);
      if (!(b.orbit.e>=0 && b.orbit.e<1)) report('eccentricity outside a bound orbit',b.orbit.e);
    }
    if (!(b.warmth>=0 && Number.isFinite(b.warmth))) report('invalid temperature in K',b.warmth);
  }
  return findings;
}
