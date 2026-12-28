use super::{number, InvalidGrazer};
use std::collections::BTreeMap;
#[derive(Clone, Debug, Default)]
pub struct Nums {
    v: BTreeMap<String, f32>,
}
impl Nums {
    pub fn read(words: &[&str]) -> Result<Nums, InvalidGrazer> {
        let mut v = BTreeMap::new();
        for word in words {
            let (name, value) = word.split_once('=').ok_or(InvalidGrazer)?;
            if name.is_empty() {
                return Err(InvalidGrazer);
            }
            v.insert(name.to_owned(), number(value)?);
        }
        Ok(Nums { v })
    }
    pub fn get(&self, n: &str, d: f32) -> f32 {
        self.v.get(n).copied().unwrap_or(d)
    }
    pub fn has(&self, n: &str) -> Option<f32> {
        self.v.get(n).copied()
    }
    pub fn set(&mut self, n: &str, x: f32) {
        self.v.insert(n.into(), x);
    }
}
