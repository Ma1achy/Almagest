export interface ParticleMotion {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

export function readParticleMotion(position: Float32Array, velocity: Float32Array, offset: number, into: ParticleMotion): void {
  into.x = position[offset]!;
  into.y = position[offset + 1]!;
  into.z = position[offset + 2]!;
  into.vx = velocity[offset]!;
  into.vy = velocity[offset + 1]!;
  into.vz = velocity[offset + 2]!;
}
