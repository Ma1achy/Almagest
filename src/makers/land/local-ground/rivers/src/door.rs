use crate::{lay::*, vector::*, place::Stone, scenes2::*, stretch::*};
pub const PLACES: [&str; 22] = [
    "gravel-bank",
    "torrent-bank",
    "lowland-bank",
    "flood-bank",
    "braided-over",
    "peat-bank",
    "dry-bank",
    "frozen-bank",
    "lake-bank",
    "tarn-bank",
    "salt-bank",
    "crater-bank",
    "pond-bank",
    "bog-bank",
    "plunge-bank",
    "curtain-bank",
    "cascade-bank",
    "stepped-bank",
    "titan-bank",
    "mars-bank",
    "hot-bank",
    "canyon-bank",
];
pub const FAR: [&str; 9] = [
    "marsh-over",
    "delta-orbit",
    "planet-bank",
    "planet-low",
    "planet-hand",
    "planet-drone",
    "planet-plane",
    "planet-high",
    "planet-orbit",
];
const PLANTED: [&str; 4] = ["planet-bank", "planet-low", "planet-hand", "planet-drone"];
#[repr(i32)]
enum Fault {
    UnknownDesign = -1,
    MissingInput = -2,
    InvalidIndex = -3,
    InvalidRecord = -4,
    MissingFormation = -5,
}
fn request(i: usize, make: impl FnOnce(&mut Held) -> Result<(), Fault>) -> i32 {
    let run = || {
        if i >= PLACES.len() + FAR.len() {
            return Err(Fault::UnknownDesign);
        }
        if named(i).starts_with("planet") && LAND.get().is_none() {
            return Err(Fault::MissingInput);
        }
        make(held(i))
    };
    run().map_or_else(|e| e as i32, |()| 0)
}
fn samples(n: usize, width: usize) -> Result<(), Fault> {
    if n.checked_mul(width) != Some(room_().len()) {
        return Err(Fault::InvalidRecord);
    }
    Ok(())
}
fn grid(nx: usize, ny: usize, width: usize) -> Result<(), Fault> {
    let words = nx.checked_mul(ny).and_then(|n| n.checked_mul(width)).ok_or(Fault::InvalidRecord)?;
    if words == 0 || words > isize::MAX as usize / size_of::<f32>() {
        return Err(Fault::InvalidRecord);
    }
    Ok(())
}
fn shape(h: &Held, id: u32) -> Result<(), Fault> {
    if id as usize >= h.site.shapes() as usize + h.site.p.set.len() {
        return Err(Fault::InvalidIndex);
    }
    Ok(())
}
fn named(i: usize) -> &'static str {
    if i < PLACES.len() {
        PLACES[i]
    } else {
        FAR[i - PLACES.len()]
    }
}
pub struct Held {
    pub i: usize,
    pub site: Site,
    pub wet: Wet,
    pub s: &'static Stretch,
    pub drops: Vec<crate::waters::Drop>,
    pub drift: V,
}
static mut SITE: Option<Held> = None;
static mut HELD: Vec<u32> = vec![];
static mut ROOM: Vec<f32> = vec![];
fn hold(v: Vec<u32>) {
    unsafe { *std::ptr::addr_of_mut!(HELD) = v }
}
fn tell(v: impl IntoIterator<Item = f32>) {
    hold(v.into_iter().map(f32::to_bits).collect())
}
fn room_() -> &'static mut Vec<f32> {
    unsafe { &mut *std::ptr::addr_of_mut!(ROOM) }
}
fn points(n: usize) -> Vec<(f32, f32)> {
    let r = room_();
    (0..n).map(|k| (r[2 * k], r[2 * k + 1])).collect()
}
fn open(i: usize, a: Args) -> Held {
    let q = ask(named(i), &a);
    let (p, wet) = plan(q.s, q.shot);
    Held { i, site: Site::new(p), wet, s: q.s, drops: q.drops, drift: q.drift }
}
fn held(i: usize) -> &'static mut Held {
    let s = unsafe { &mut *std::ptr::addr_of_mut!(SITE) };
    if s.as_ref().map_or(true, |q| q.i != i) {
        *s = Some(open(i, Args(if PLANTED.contains(&named(i)) { &[("own", 600.0)] } else { &[] })));
    }
    s.as_mut().expect("the requested river was retained or just opened")
}
fn lift(i: usize, x: f32, y: f32) -> f32 {
    if named(i).starts_with("planet") {
        (x * x + y * y) / (2.0 * crate::planet::R)
    } else {
        0.0
    }
}
#[no_mangle]
pub extern "C" fn at() -> *const u32 {
    unsafe { (*std::ptr::addr_of!(HELD)).as_ptr() }
}
#[no_mangle]
pub extern "C" fn size() -> usize {
    unsafe { (*std::ptr::addr_of!(HELD)).len() }
}
#[no_mangle]
pub extern "C" fn room(n: usize) -> *mut f32 {
    let r = room_();
    r.resize(n, 0.0);
    r.as_mut_ptr()
}
fn read_land(bytes: usize) -> Result<(), crate::packed::LandFault> {
    use crate::packed::{unpack, LandFault};
    if LAND.get().is_some() {
        return Err(LandFault::AlreadyLoaded);
    }
    let room = std::mem::take(room_());
    if bytes > std::mem::size_of_val(room.as_slice()) {
        return Err(LandFault::Truncated);
    }
    let data: Vec<_> = room.into_iter().flat_map(f32::to_le_bytes).take(bytes).collect();
    let land = unpack(&data)?;
    LAND.set(crate::planet::load(land)).map_err(|_| LandFault::AlreadyLoaded)
}

#[no_mangle]
pub extern "C" fn land(bytes: usize) -> i32 {
    match read_land(bytes) {
        Ok(()) => 0,
        Err(fault) => fault as i32,
    }
}

pub fn flow_of(h: &Held) -> crate::flow::Flow {
    current(&h.site, &h.wet, h.s).1
}

fn current(site: &Site, q: &Wet, s: &Stretch) -> (crate::place::Strewn, crate::flow::Flow) {
    let dmin = q.cell * 2.0;
    let r = 0.5 * q.n as f32 * q.cell + 0.5;
    let (sw, _) = site.laid([q.about.0 - r, q.about.1 - r, q.about.0 + r, q.about.1 + r], dmin);
    let flow = crate::flow::Flow::new(&crate::flow::Ask {
        at: q.about,
        n: q.n,
        dx: q.cell,
        bed: &|x, y| sw.top(x, y, s.base(x, y), dmin),
        level: &|x, y| s.level(x, y),
        way: (q.near.tx, q.near.ty),
        speed: q.near.v.u,
        g: q.liquid.0,
        tension: q.liquid.1,
        life: q.life,
        waves: 1.0,
    });
    (sw, flow)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn the_same_stones_and_current() {
        let Ok(d) = std::env::var("RIVERS_OLD") else { return };
        if let Ok(f) = std::env::var("RIVER_LAND") {
            assert!(LAND
                .set(crate::planet::load(crate::packed::unpack(&std::fs::read(f).unwrap()).unwrap()))
                .is_ok());
        }
        for v in std::env::var("RIVERS").unwrap_or("gravel-bank".into()).split(',') {
            let t = std::fs::read_to_string(format!("{d}/{v}.txt")).unwrap();
            let q = ask(v, &Args(&[("scale", 0.4)]));
            let (place, wet) = plan(q.s, q.shot);
            let (sw, f) = current(&Site::new(place), &wet, q.s);
            let old: Vec<Vec<f32>> = t
                .lines()
                .filter(|l| l.starts_with("stone "))
                .map(|l| l.split(' ').skip(1).map(|x| x.parse().unwrap()).collect())
                .collect();
            assert_eq!(old.len(), sw.all.len());
            let mut far = 0.0f32;
            for (a, b) in old.iter().zip(&sw.all) {
                far = far.max((a[0] - b.p.0).abs()).max((a[1] - b.p.1).abs()).max((a[2] - b.p.2).abs());
            }
            let mut e = [0.0f32; 7];
            for l in t.lines().filter(|l| l.starts_with("f ")) {
                let w: Vec<f32> = l.split(' ').skip(1).map(|x| x.parse().unwrap()).collect();
                for k in 0..7 {
                    e[k] = e[k].max((f.a[w[0] as usize][k] - w[k + 1]).abs());
                }
            }
            println!("{v}: {} stones, farthest off {far:e} m; flow map off at most {e:?}", old.len());
            assert!(far < 1e-4 && e.iter().all(|x| *x < 2e-3));
        }
    }
}

#[path = "water/banks.rs"]
mod banks;
#[path = "waves/spray.rs"]
mod spray;
#[path = "surface/surface.rs"]
mod surface;
