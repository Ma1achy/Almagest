export type Vec = [number, number, number];

export function drawnCamera(eye: Vec, turnRad: number, pitchRad: number, width = 320, height = 214, focalPx = 280) {
  const cy = Math.cos(turnRad), sy = Math.sin(turnRad), cp = Math.cos(pitchRad), sp = Math.sin(pitchRad);
  const forward: Vec = [sy * cp, sp, cy * cp], right: Vec = [cy, 0, -sy];
  const down: Vec = [sy * sp, -cp, cy * sp], back: Vec = [-forward[0], -forward[1], -forward[2]];
  const ray = (px: number, py: number): Vec => {
    const u = (px - width / 2) / focalPx, v = (py - height / 2) / focalPx;
    return [0, 1, 2].map(i => forward[i]! + u * right[i]! + v * down[i]!) as Vec;
  };
  return { eye, width, height, focalPx, forward, right, down, back, rows: [...right, ...down, ...back], ray };
}
