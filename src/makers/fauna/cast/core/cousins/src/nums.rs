//! A genome as it crosses from kinship.ts: names and numbers on one line. A name nobody asks for is a mistake, so it can be listed.
use std::{cell::RefCell, collections::{BTreeMap, BTreeSet}, rc::Rc};
#[derive(Clone, Debug, Default)] pub struct Nums { v: BTreeMap<String, f32>, asked: Rc<RefCell<BTreeSet<String>>> }
impl Nums {
    pub fn read(words: &[&str]) -> Nums { let mut v = BTreeMap::new(); for w in words { if let Some((a, b)) = w.split_once('=') { if let Ok(x) = b.parse() { v.insert(a.to_string(), x); } } } Nums { v, asked: Default::default() } }
    pub fn get(&self, n: &str, d: f32) -> f32 { self.asked.borrow_mut().insert(n.into()); self.v.get(n).copied().unwrap_or(d) }
    pub fn has(&self, n: &str) -> Option<f32> { self.asked.borrow_mut().insert(n.into()); self.v.get(n).copied() }
    pub fn set(&mut self, n: &str, x: f32) { self.v.insert(n.into(), x); }
    pub fn unread(&self) -> Vec<String> { let a = self.asked.borrow(); self.v.keys().filter(|k| !a.contains(*k)).cloned().collect() }
}
