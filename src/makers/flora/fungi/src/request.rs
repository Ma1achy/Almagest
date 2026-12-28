use std::collections::HashMap;
#[derive(Debug)]
#[repr(i32)]
pub enum Fault {
    UnknownDesign = -1,
    MissingInput = -2,
    InvalidIndex = -3,
    InvalidRecord = -4,
    MissingFormation = -5,
}
pub struct Opt(HashMap<String, String>);
impl Opt {
    pub fn read(key: &str) -> Result<(&str, Self), Fault> {
        let mut words = key.split_whitespace();
        let name = words.next().ok_or(Fault::MissingInput)?;
        let mut values = HashMap::new();
        for word in words {
            let (k, v) = word.split_once('=').ok_or(Fault::InvalidRecord)?;
            if k.is_empty() || v.is_empty() {
                return Err(Fault::InvalidRecord);
            }
            if !matches!(k, "kind" | "on") {
                let value = v.parse::<f32>().map_err(|_| Fault::InvalidRecord)?;
                if !value.is_finite() || (matches!(k, "w" | "h" | "n") && value < 1.0) {
                    return Err(Fault::InvalidRecord);
                }
            }
            values.insert(k.into(), v.into());
        }
        Ok((name, Self(values)))
    }
    pub fn f(&self, k: &str, d: f32) -> f32 {
        self.0.get(k).map_or(d, |v| v.parse().expect("Opt::read checked the numeric fields"))
    }
    pub fn s<'a>(&'a self, k: &str, d: &'a str) -> &'a str {
        self.0.get(k).map_or(d, String::as_str)
    }
}
