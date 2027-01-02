use super::run_seen;
use crate::record::world;
use std::cell::Cell;

thread_local! {
    pub(super) static TODAY_CALLS: Cell<usize> = const { Cell::new(0) };
}

#[test]
fn shares_the_present_snapshot() {
    let record = world("terra").expect("terra is the mobile plate reference");
    let mut ages = Vec::new();
    TODAY_CALLS.with(|calls| calls.set(0));
    let _crust = run_seen(&record, 16, 10, &mut |ago, _, _, _, _| {
        ages.push(ago);
    });
    assert_eq!(
        ages,
        [436.0, 396.0, 356.0, 316.0, 276.0, 236.0, 196.0, 156.0, 116.0, 76.0, 36.0, 0.0],
    );
    assert_eq!(TODAY_CALLS.with(Cell::get), ages.len());
}

#[test]
fn charter_buffers_keep_their_bits() {
    let record = world("terra").expect("terra is the mobile plate reference");
    let history = crate::crust::below(&record, 16, 32, 10);
    let arrival = crate::crust::below(&record, 16, 32, 0);
    assert!(arrival.ages.is_empty());
    let hash = |data: &[f32]| {
        data.iter().flat_map(|x| x.to_le_bytes()).fold(0xcbf29ce484222325u64, |h, b| {
            (h ^ b as u64).wrapping_mul(0x100000001b3)
        })
    };
    let present = |out: &crate::crust::Below| {
        [hash(&out.nodes), hash(&out.plates), hash(&out.vents), hash(&out.edges)]
    };
    assert_eq!(present(&arrival), present(&history));
    // source: FNV-1a of the native terra charter before changing the force walk, 16 coarse and 32 fine
    assert_eq!(present(&arrival), [
        8044425610561018920, 11487718413662652004, 10881589043098434817, 14722291259053109823,
    ]);
    assert_eq!(hash(&history.ages), 7698974548529393903);
}
