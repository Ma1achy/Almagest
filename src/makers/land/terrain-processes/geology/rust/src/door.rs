use crate::{
    forms::*, globe::*, grid::*, m::*, optics::*, patch::*, plates::*, record::world, rock::*, view::*,
};
pub const WORLDS: [&str; 6] = crate::record::WORLDS;

pub const PAINT: [f32; 3] = [0.61, 0.55, 0.465];
struct World {
    g: Globe,
    rk: Rocks,
    site: Site,
    faces: Vec<Site>,
    nodes: Nodes,
}
static mut WORLD: Option<World> = None;
static mut HELD: Vec<f32> = vec![];
static mut ROOM: Vec<f64> = vec![];
fn hold(v: Vec<f32>) {
    unsafe { *std::ptr::addr_of_mut!(HELD) = v }
}
fn room_() -> &'static mut Vec<f64> {
    unsafe { &mut *std::ptr::addr_of_mut!(ROOM) }
}
#[repr(i32)]
enum Fault {
    UnknownDesign = -1,
    MissingInput = -2,
    InvalidIndex = -3,
    InvalidRecord = -4,
}

fn here() -> Result<&'static mut World, Fault> {
    unsafe { (*std::ptr::addr_of_mut!(WORLD)).as_mut().ok_or(Fault::MissingInput) }
}

fn check_grid(n: usize) -> Result<(), Fault> {
    if n < 4 || n.checked_mul(n).and_then(|v| v.checked_mul(6 * size_of::<f32>())).is_none() {
        return Err(Fault::InvalidRecord);
    }
    Ok(())
}

fn directions(r: &[f64], count: usize) -> Result<(), Fault> {
    if count.checked_mul(3) != Some(r.len())
        || r.chunks_exact(3).any(|v| !v.iter().all(|x| x.is_finite()) || !v.iter().any(|x| x.abs() >= 0.1))
    {
        return Err(Fault::InvalidRecord);
    }
    Ok(())
}
#[no_mangle]
pub extern "C" fn at() -> *const f32 {
    unsafe { (*std::ptr::addr_of!(HELD)).as_ptr() }
}
#[no_mangle]
pub extern "C" fn size() -> usize {
    unsafe { (*std::ptr::addr_of!(HELD)).len() }
}
#[no_mangle]
pub extern "C" fn room(n: usize) -> *mut f64 {
    let r = room_();
    r.resize(n, 0.0);
    r.as_mut_ptr()
}
fn painted() -> Nodes {
    let mut n = Nodes::new(Band::Eye);
    let read = |t: &[f32; 8], w: f32| -> f32 {
        if w <= WAVES[0] {
            return t[0];
        }
        for k in 0..7 {
            if w <= WAVES[k + 1] {
                return mix(t[k], t[k + 1], (w - WAVES[k]) / (WAVES[k + 1] - WAVES[k]));
            }
        }
        t[7]
    };
    n.wave = PAINT;
    n.r = TABLE.iter().map(|t| PAINT.map(|w| read(t, w))).collect();
    let rust = Nodes::new(Band::Eye).rust;
    n.rust = PAINT.map(|w| {
        if w >= 0.55 {
            mix(rust[1], rust[0], (w - 0.55) / 0.10)
        } else {
            mix(rust[2], rust[1], (w - 0.45) / 0.10)
        }
    });
    n
}
#[cfg_attr(target_arch = "wasm32", no_mangle)]
pub extern "C" fn open(which: usize, n: usize) -> i32 {
    make_open(which, n).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_open(which: usize, n: usize) -> Result<(), Fault> {
    let rc = WORLDS.get(which).and_then(|name| world(name)).ok_or(Fault::UnknownDesign)?;
    check_grid(n)?;
    unsafe { *std::ptr::addr_of_mut!(WORLD) = None }
    let g = Globe::new(&rc, n);
    let rk = Rocks::new(&g.s);
    let bare = |d: D3| Site { f: Frame::new(d, rc.radius), p: vec![], arch: None, spring: None };
    let faces = (0..6)
        .map(|k| {
            let mut d = [0.0; 3];
            d[k / 2] = if k % 2 == 0 { 1.0 } else { -1.0 };
            bare(d)
        })
        .collect();
    let site = bare([0.0, 0.0, 1.0]);
    unsafe { *std::ptr::addr_of_mut!(WORLD) = Some(World { g, rk, site, faces, nodes: painted() }) };
    Ok(())
}

#[no_mangle]
pub extern "C" fn site(halves: usize, cells: usize, steps: usize, arch: u32, spring: u32) -> i32 {
    make_site(halves, cells, steps, arch, spring).map_or_else(|fault| fault as i32, |()| 0)
}
fn make_site(halves: usize, cells: usize, steps: usize, arch: u32, spring: u32) -> Result<(), Fault> {
    let w = here()?;
    let r = room_();
    let extra = 3 + 5 * ((arch > 0) as usize + (spring > 0) as usize);
    if halves.checked_add(extra) != Some(r.len()) || !r.iter().all(|x| x.is_finite()) {
        return Err(Fault::InvalidRecord);
    }
    directions(&r[..3], 1)?;
    if halves > 0 {
        check_grid(cells)?;
    }
    let d = [r[0], r[1], r[2]];
    let h: Vec<f64> = r[3..3 + halves].to_vec();
    let mut o = 3 + halves;
    let mut five = |on: u32| {
        if on > 0 {
            o += 5;
            Some([r[o - 5] as f32, r[o - 4] as f32, r[o - 3] as f32, r[o - 2] as f32, r[o - 1] as f32])
        } else {
            None
        }
    };
    let (a, s) = (five(arch), five(spring));
    let mut st = Site { f: Frame::new(d, w.g.s.rc.radius), p: vec![], arch: None, spring: None };
    if halves > 0 {
        w.g.refine(&w.rk, &mut st, cells, &h, steps);
    }
    st.arch = a.map(|v| Arch { x: v[0], y: v[1], z: v[2], t: v[3], seed: v[4] as u32 });
    st.spring = s.map(|v| Spring { x: v[0], y: v[1], z: v[2], t: v[3], seed: v[4] as u32 });
    w.site = st;
    Ok(())
}

#[path = "crust_request.rs"]
mod crust_request;
#[path = "surface_request.rs"]
mod surface_request;
