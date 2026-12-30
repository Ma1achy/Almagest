fn exposed(s: SurfaceSample, light: vec3f) -> vec3f { return linear_to_srgb(light * s.incident.exposure); }
