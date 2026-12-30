const NEB_FILLED: u32 = 0u;
const NEB_SHEET: u32 = 1u;
const NEB_FRONT: u32 = 2u;

fn neb_ray(off: u32, sx: f32, sy: f32, focal_px: f32) -> NebPieces {
  let place = neb_row(off, NEB_PLACE);
  let what = neb_row(off, NEB_WHAT);
  let frame = pic_views[bitcast<u32>(what.z)];
  let grid_m = neb_row(off, NEB_SIZE).x;
  let c = place.xyz / grid_m;
  let oc = -(frame.right * c.x + frame.down * c.y - frame.back * c.z);
  let d = normalize(frame.right * sx + frame.down * sy - frame.back * focal_px);
  switch (bitcast<u32>(what.y)) {
    case NEB_FILLED: { return neb_filled(off, oc, d, focal_px); }
    case NEB_SHEET: { return neb_sheet(off, oc, d, focal_px); }
    case NEB_FRONT: { return neb_front(off, oc, d, focal_px); }
    default: { return neb_begin(0.0, 0.0, 1u); }
  }
}
