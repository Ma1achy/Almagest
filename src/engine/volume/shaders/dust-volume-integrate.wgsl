// #import ../../points/shaders/splat-types.wgsl

// The dust march's within-step integrator, shared by every march over the
// dust volume (this tree's and the reconstruction's): take this file whole.
//
// A step holds one extinction sample, so it is a segment of uniform optical
// depth dtau with uniform emission. Its own emission, summed over the
// segment and attenuated to the segment's front, is the emission times
// (1 - e^-dtau) / dtau (self_atten_phi). The midpoint rule e^(-dtau / 2)
// darkens it as the step grows: on a uniform slab of tau_V 6 in 32 / 16 / 8
// steps by 0.15 / 0.6 / 2.3 %, and on a GAMER slab (tau_V 2 to 6, 200 pc,
// 0.5 pc footprint, 16-frame jitter, the CPU GAMER twin) by 5-9 / 12-16 /
// 22-24 %, against 1-2 / 2-5 / 5-9 % with the exact factor. The
// stellar segments (star_segment) already integrate this way.
fn dv_step_self(k_dtau: vec3f) -> vec3f {
  return self_atten_phi(k_dtau);
}
