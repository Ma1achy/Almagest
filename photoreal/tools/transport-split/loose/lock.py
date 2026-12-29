F='src/shaders/photometric/dust-volume-march.wgsl'; s=open(F).read()
s=s.replace('''// Dust samples in a step of smooth optical depth dtau.''','''// Where the walk's samples lie must not depend on the camera, or fine dust between them
// flickers as it moves. So a step ends on a plane fixed in the scene: planes across the
// axis nearest the ray's, a power of two apart, so finer ones hold the coarser. x: place
// along that axis, y: its change with t.
fn ks_walk_axis(g: KsGeom) -> vec2f {
  let a = abs(g.dir);
  let k = select(select(2u, 1u, a.y >= a.z), 0u, a.x >= max(a.y, a.z));
  return vec2f(select(-g.eye[k], g.eye[k], g.dir[k] >= 0.0), a[k]);
}
fn ks_walk_pitch(dt: f32, rate: f32) -> f32 { return exp2(round(log2(max(dt * rate, 1e-30)))); }
// Distance in t from t to the next plane `pitch` apart; one a rounding error away is passed.
fn ks_walk_next(ax: vec2f, t: f32, pitch: f32) -> f32 {
  let s = (ax.x + ax.y * t) / pitch;
  return (floor(s + 1.05) - s) * pitch / ax.y;
}
// Dust samples in a step of smooth optical depth dtau.''',1)
# steps
import re
a='''      let plan = dv_plan(step_t, left);
      let dt = min(plan, t_end - t);
'''
assert s.count(a)==2
s=s.replace(a,'''      var plan = dv_plan(step_t, left);
      if (KS_WALK && u_acc.walk.w < 0.0) { plan = ks_walk_next(axis, t, ks_walk_pitch(step_t, axis.y)); }
      let dt = min(plan, t_end - t);
''')
b='''        let plan = dv_plan(step_t, left);
        let dt = min(plan, s_t1 - t);
'''
assert s.count(b)==1
s=s.replace(b,'''        var plan = dv_plan(step_t, left);
        if (KS_WALK && u_acc.walk.w < 0.0) { plan = ks_walk_next(axis, t, ks_walk_pitch(step_t, axis.y)); }
        let dt = min(plan, s_t1 - t);
''')
s=s.replace('ks_walk_step(step_t, u_acc.walk.w,','ks_walk_step(step_t, abs(u_acc.walk.w),').replace('select(u_acc.walk.w, min(u_acc.walk.w, 1.0),','select(abs(u_acc.walk.w), min(abs(u_acc.walk.w), 1.0),')
n=s.count('if (KS_WALK) { knot = ks_knot('); assert n==3,n
s=s.replace('if (KS_WALK) { knot = ks_knot(','let axis = ks_walk_axis(g);\n    if (KS_WALK) { knot = ks_knot(')
# samples
old=s[s.index('  let n = ks_walk_n(max(a.dust'):s.index('    let hw = hi * g.d_len;')]
new='''  let lock = u_acc.walk.w < 0.0;
  let ax = ks_walk_axis(g);
  // A step cut short by a cell's face keeps the sample spacing of the whole one.
  let whole = select(dt, ks_walk_pitch(dt, ax.y) / ax.y, lock);
  let n = ks_walk_n(max(a.dust, b.dust) * whole, whole * g.d_len / max(fp, 1e-30));
  let h = whole / n;
  let width = max(max(fp, u_acc.cfg.x * h * g.d_len), vt_frame.pix.y);
  var ta = t;
  for (var i = 0.0; i < 130.0; i += 1.0) {
    if (!lock) { ta = t + i * h; }
    var hi = min(h, t + dt - ta);
    if (lock) { hi = min(ks_walk_next(ax, ta, h * ax.y), t + dt - ta); }
    if (hi <= 0.0 || (!lock && i >= n)) { break; }
'''
s=s.replace(old,new)
# advance at the loop's end
e='''    if (g.k_term * m_tau > g.term_tau) { return false; }
  }
  return true;'''
assert s.count(e)==1
s=s.replace(e,'''    if (g.k_term * m_tau > g.term_tau) { return false; }
    ta += hi;
  }
  return true;''')
s=s.replace("// compact source shines on the ray, whose place in the dust a long step blurs.\n","// compact source shines on the ray, whose place in the dust a long step blurs.\n",1)
open(F,'w').write(s)
