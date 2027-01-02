#![allow(non_snake_case)]
use std::cell::RefCell;
mod lanes;
#[path = "laws.twin.rs"]
mod laws;
#[path = "rows.twin.rs"]
mod rows;
#[allow(dead_code, unused_parens)]
#[path = "../../../../../core/random/lattice.twin.rs"]
mod lattice;
mod rain {
    pub use super::lattice::lattice_terrain as hash;
}
use lanes::Wide;
use laws::{Crater, Sample};

#[derive(Default)]
struct Sum<T> {
    heightM: T,
    shortestM: f64,
    slope: f64,
    varianceM2: f64,
}

struct World {
    axis: [f64; 3],
    seed: f64,
    age: f64,
}

#[derive(Default)]
struct Ground {
    cover: Vec<f64>,
    h: f64,
    n1: f64,
    fresh: f64,
    rubble: f64,
    bared: f64,
    lastN1: f64,
    soilM: f64,
    blocks: bool,
    airless: bool,
    creeps: bool,
    heightAlone: bool,
}

#[derive(Default)]
struct Block {
    table: Vec<f64>,
    craters: Vec<Crater>,
    indices: Vec<u32>,
    samples: Vec<Sample>,
    fields: Vec<f64>,
    ground: Ground,
}

thread_local! {
    static BLOCK: RefCell<Block> = RefCell::default();
}

macro_rules! buffer {
    ($name:ident, $item:ty) => {
        #[no_mangle]
        pub extern "C" fn $name(count: usize) -> *mut $item {
            BLOCK.with_borrow_mut(|block| {
                block.$name.resize(count, <$item>::default());
                block.$name.as_mut_ptr()
            })
        }
    };
}
buffer!(table, f64);
buffer!(craters, Crater);
buffer!(indices, u32);
buffer!(samples, Sample);
buffer!(fields, f64);

#[no_mangle]
pub extern "C" fn broad(seed: f64, age: f64, x: f64, y: f64, z: f64, width: usize) -> i32 {
    BLOCK.with_borrow_mut(|b| {
        let world = World { seed, age, axis: [x, y, z] };
        if width == 0 || b.fields.len() != b.samples.len() * width { return -4; }
        for (p, fields) in b.samples.iter().zip(b.fields.chunks_exact_mut(width)) {
            laws::moonFields(&b.table, &world, [p.x, p.y, p.z], fields, 0.0);
        }
        0
    })
}

#[no_mangle]
pub extern "C" fn hills(texel: f64, shortestM: f64, fine: bool, waveM: f64, amplitudeM: f64, exponent: f64, seed: f64, leastM: f64) {
    BLOCK.with_borrow_mut(|b| {
        for chunk in b.samples.chunks_mut(Wide::COUNT) {
            let point = |i: usize| chunk[i.min(chunk.len() - 1)];
            let p = [Wide::read(|i| point(i).x), Wide::read(|i| point(i).y), Wide::read(|i| point(i).z)];
            let mut sum = Sum { shortestM, varianceM2: 0.0, heightM: Wide::zero(), slope: if fine { chunk[0].slope } else { 0.0 } };
            let h = rows::fbm(&b.table, p, waveM, amplitudeM, exponent, texel, seed, leastM, true, &mut sum);
            for (i, sample) in chunk.iter_mut().enumerate() {
                sample.slope = sum.slope;
                if fine {
                    sample.fineM = h.values()[i];
                } else {
                    sample.roughM = h.values()[i];
                    sample.broadM = sum.heightM.values()[i];
                }
            }
        }
    })
}

#[no_mangle]
pub extern "C" fn stamp(texel: f64, lastN1: f64, airless: bool, heightAlone: bool, after: bool) -> i32 {
    BLOCK.with_borrow_mut(|b| {
        let g = &mut b.ground;
        g.lastN1 = lastN1;
        g.airless = airless;
        g.creeps = airless;
        g.blocks = airless && !heightAlone;
        g.heightAlone = heightAlone;
        for p in &mut b.samples {
            if after && p.plainAge <= 0.0 { continue; }
            g.cover.clear();
            g.h = 0.0;
            g.n1 = p.n1;
            g.fresh = p.fresh;
            g.bared = p.bared;
            g.rubble = p.rubble;
            g.soilM = p.soilM;
            let (from, to) = if after { (-1.0, p.plainAge) } else { (p.plainAge, 1e30) };
            for &index in &b.indices {
                let Some(k) = b.craters.get(index as usize) else { return -3 };
                if laws::outsideAge(k, from, to) { continue; }
                let along = [p.x - k.c[0], p.y - k.c[1], p.z - k.c[2]];
                let q = laws::dot(along, along);
                let reach = laws::impactReachM(k.R, if airless { texel } else { 0.0 });
                if q < reach * reach {
                    laws::stampDetailed(&b.table, k, q.sqrt(), along, texel, g, p.base);
                }
            }
            p.h = g.h;
            p.n1 = g.n1;
            p.fresh = g.fresh;
            p.bared = g.bared;
            p.rubble = g.rubble;
        }
        0
    })
}
