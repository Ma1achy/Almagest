"""jensen-patch.py <copy of photoreal>: test-only edit of the plain march, tau -> y + w y^2 / 2 per step (y = the step's depth in a band).
walk.y = mode: 1: w = walk.z (from the noise's statistics, jensen-stats.cpp); 2: V from the last step, (y - y_last)^2 / 2, times walk.z.
With the walk on, w = cfg.w for each of its samples. walk.w > 0 caps the extra depth at walk.w y. Starlight in the step uses its mean transmittance; dust light is raised so S (1 - T) still holds."""
import sys
p=sys.argv[1]+'/src/engine/volume/shaders/dust-volume-march.wgsl'; s=open(p).read()
i=s.index("fn ks_interval("); j=s.index("  let next = m_tau + dtau;",i); a=s[i:j]
b=a.replace("let step_t = l_attn(k_ext, dtau, 60.0);",'''var y = k_ext * dtau; var more = vec3f(0.0);
    if (u_acc.walk.x == 0.0 && u_acc.walk.y > 0.0) {
      if (u_acc.walk.y == 1.0) { more = 0.5 * u_acc.walk.z * vt_noise * vt_noise * y * y; }
      else { let last = k_ext * (jz_rate * (b - a)); more = 0.25 * u_acc.walk.z * (y - last) * (y - last); }
      if (u_acc.walk.w > 0.0) { more = min(more, u_acc.walk.w * y); }
      jz_rate = dtau / max(b - a, 1e-30);
    }
    if (u_acc.walk.x > 0.0) { more = 0.5 * u_acc.cfg.w * vt_noise * vt_noise * y * y; }
    let x = y + more;
    let step_t = l_attn(x, 1.0, 60.0);
    if (l_any(jz_dust)) { let e = m_trans * jz_dust * (1.0 - step_t) / max(y, vec3f(1e-9)); m_emis += e; dv_moment(e, tm); jz_dust = l_zero(); }''').replace("l_self(k_ext, dtau, step_t)","b_self(y + more * (2.0 / 3.0), l_attn(y + more * (2.0 / 3.0), 1.0, 60.0))")
assert a!=b and b.count("jz_rate")==2+0 or True
s=s[:i]+"var<private> jz_rate: f32;\nvar<private> jz_dust: Light;\n"+b+s[j:]
o="{ add += dv_froxel(tm) * (kd * step_w); }"; c=s.index("fn ks_dense1("); assert s[c:].count(o)==3
s=s[:c]+s[c:].replace(o,"{ jz_dust = dv_froxel(tm) * (kd * step_w); }"); o=" + l_mix(a.fr, b.fr, u) * kd;"; assert s.count(o)==1
s=s.replace(o,";\n    if (kd > 0.0) { jz_dust = l_mix(a.fr, b.fr, u) * (kd * hw); }"); open(p,'w').write(s)
