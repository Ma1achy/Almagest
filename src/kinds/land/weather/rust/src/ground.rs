use crate::{kinds::*, state::*};
pub fn say(w: &World, s: &Site, t: Tick) -> (Air, Sky) {
    let a = air(w, s, t);
    let k = read(w, &a);
    (a, k)
}

#[cfg(test)]
mod samples;
