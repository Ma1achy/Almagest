// Cost of the regions at full resolution: new free step, old one, no regions; a region full-frame and two disc views.
import { readFileSync, writeFileSync } from 'node:fs';
const { mat3ToQuat } = await import('/src/rosse-core/camera') as any;
const B = process.env.LAB+'/tmp/bakeoff/nebulae/', m = JSON.parse(readFileSync(B + 'scratch/cpu/T3/02a.json', 'utf8')), old = JSON.parse(readFileSync(B + 'shots/time4.json', 'utf8'));
const f = m.dir as number[], dist = m.half / Math.tan(Math.PI / 9) / m.pc, from = m.centre.map((x: number, i: number) => x - f[i]! * dist);
const up = [0, 0, 1], a = f[2]!, u = up.map((x, i) => x - a * f[i]!), n = Math.hypot(...u); for (let i = 0; i < 3; i++) u[i]! /= n;
const r = [u[1]! * f[2]! - u[2]! * f[1]!, u[2]! * f[0]! - u[0]! * f[2]!, u[0]! * f[1]! - u[1]! * f[0]!];
const cam = { mode: 'fly', flyPos: from, flyQuat: [...mat3ToQuat(new Float32Array([...r, ...u.map(x => -x), ...f.map(x => -x)]))], flyBankRad: 0, fovYDeg: 40, flyVel: [0, 0, 0], nearClip: 1e-5 };
const views = [['region-02a', cam, 2e-6], ...['wide-across-out-p', 'sun-centre-p'].map(id => { const j = old.find((x: any) => x.id === id); return [id.slice(0, -2), j.camera, j.wiggle]; })] as any[], jobs: any[] = [];
for (const [id, camera, wiggle] of views) for (const root of ['c9', 'c9old', 'c9none']) jobs.push({ id: `${id}-${root}`, preset: 'milky_way', width: 3024, height: 1890, camera, root: `${B}shoot/${root}/photoreal`, settle: 2000, time: 7, wiggle });
writeFileSync(B + 'shots/time5.json', JSON.stringify(jobs, null, 1));
writeFileSync(B + 'shots/look5.json', JSON.stringify([{ id: 'region-02a', preset: 'milky_way', width: 1200, height: 1200, camera: cam, root: `${B}shoot/c9/photoreal`, survey: undefined, settle: 6000 }], null, 1));
