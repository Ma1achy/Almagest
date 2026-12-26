export interface RaySource { source: number; age: number; motionPx: number; stale: boolean; tile?: number }
export interface PageView {
  now: number[]; page: number[]; need: number[]; near: number; depth: number; age: number;
}

// source: cl_ray, cl_exit, cl_project and cl_covered in dust-closure.wgsl. The page's corners use the same projection in Closure.bounds.
export function pageSource(view: PageView, x: number, y: number): RaySource {
  const { now, page, near, depth, need, age } = view;
  const ax = (2 * x + 1 - now[3]!) / now[11]!, ay = (2 * y + 1 - now[7]!) / now[11]!;
  const o: number[] = [], d: number[] = [];
  for (let i = 0; i < 3; i++) {
    const s = now[i]! * ax + now[4 + i]! * ay;
    o.push(now[12 + i]! + s * now[15]!);
    d.push(s - now[8 + i]!);
  }
  let front = -depth, back = depth;
  if (near > 0) {
    const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
    const a = dot(d, d), b = dot(o, d);
    front = Math.max((-b + Math.sqrt(Math.max(0, b * b - a * (dot(o, o) - near * near)))) / a, 1e-5);
    back = 40;
  }
  let covered = true, motionPx = 0;
  for (const t of [front, back]) {
    const dot = (i: number) => (o[0]! + t * d[0]!) * page[i]! + (o[1]! + t * d[1]!) * page[i + 1]! + (o[2]! + t * d[2]!) * page[i + 2]!;
    const z = page[15]! - dot(8);
    const u = page[11]! * dot(0) / Math.max(z, 1e-9), v = page[11]! * dot(4) / Math.max(z, 1e-9);
    const px = (u + page[3]! - 1) / 2, py = (v + page[7]! - 1) / 2;
    if (near && z <= 0 || px < need[0]! + 1 || py < need[1]! + 1 || px > need[2]! - 2 || py > need[3]! - 2) covered = false;
    motionPx = Math.max(motionPx, Math.hypot(u - ax * page[11]!, v - ay * page[11]!) / 2);
  }
  return { source: !covered ? 3 : near ? 2 : 1, age: covered ? age : 0, motionPx, stale: covered && age > 1 };
}
