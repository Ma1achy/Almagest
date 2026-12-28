use std::collections::BTreeMap;
#[derive(Clone, Debug, PartialEq)]
pub enum J {
    Nil,
    Is(bool),
    N(f32),
    S(String),
    L(Vec<J>),
    O(BTreeMap<String, J>),
}
static NIL: J = J::Nil;
impl J {
    pub fn read(s: &str) -> J {
        let s: String = s
            .lines()
            .map(|l| {
                let t = l.find("//").map(|i| &l[..i]).unwrap_or(l);
                format!("{t}\n")
            })
            .collect();
        let b = s.as_bytes();
        let mut i = 0;
        J::part(b, &mut i)
    }
    fn gap(b: &[u8], i: &mut usize) {
        while *i < b.len() && (b[*i] as char).is_whitespace() {
            *i += 1;
        }
    }
    fn part(b: &[u8], i: &mut usize) -> J {
        J::gap(b, i);
        match b[*i] {
            b'{' => {
                *i += 1;
                let mut o = BTreeMap::new();
                loop {
                    J::gap(b, i);
                    if b[*i] == b'}' {
                        *i += 1;
                        return J::O(o);
                    }
                    if b[*i] == b',' {
                        *i += 1;
                        continue;
                    }
                    let J::S(k) = J::part(b, i) else { unreachable!("compiled animal records have quoted property names") };
                    J::gap(b, i);
                    assert!(b[*i] == b':', "colon wanted after {k}");
                    *i += 1;
                    let v = J::part(b, i);
                    o.insert(k, v);
                }
            }
            b'[' => {
                *i += 1;
                let mut o = vec![];
                loop {
                    J::gap(b, i);
                    if b[*i] == b']' {
                        *i += 1;
                        return J::L(o);
                    }
                    if b[*i] == b',' {
                        *i += 1;
                        continue;
                    }
                    o.push(J::part(b, i));
                }
            }
            b'"' => {
                let a = *i + 1;
                *i = a;
                while b[*i] != b'"' {
                    *i += 1;
                }
                *i += 1;
                J::S(String::from_utf8_lossy(&b[a..*i - 1]).into())
            }
            _ => {
                let a = *i;
                while *i < b.len() && !b",]} \n\t\r:".contains(&b[*i]) {
                    *i += 1;
                }
                let w = std::str::from_utf8(&b[a..*i]).expect("ASCII delimiters bound this slice of a Rust string");
                match w {
                    "true" => J::Is(true),
                    "false" => J::Is(false),
                    "null" => J::Nil,
                    _ => J::N(w.parse().expect("the only unquoted scalar left in the compiled records is a number")),
                }
            }
        }
    }
    pub fn get(&self, k: &str) -> &J {
        if let J::O(o) = self {
            o.get(k).unwrap_or(&NIL)
        } else {
            &NIL
        }
    }
    pub fn has(&self, k: &str) -> bool {
        *self.get(k) != J::Nil
    }
    pub fn n(&self, k: &str, d: f32) -> f32 {
        match self.get(k) {
            J::N(x) => *x,
            J::Is(b) => *b as i32 as f32,
            _ => d,
        }
    }
    pub fn is(&self, k: &str) -> bool {
        matches!(self.get(k), J::Is(true))
    }
    pub fn s(&self, k: &str) -> &str {
        if let J::S(s) = self.get(k) {
            s
        } else {
            ""
        }
    }
    pub fn list(&self) -> &[J] {
        if let J::L(l) = self {
            l
        } else {
            &[]
        }
    }
    pub fn l(&self, k: &str) -> &[J] {
        self.get(k).list()
    }
    pub fn num(&self) -> f32 {
        if let J::N(x) = self {
            *x
        } else {
            0.0
        }
    }
    pub fn nums(&self) -> Vec<f32> {
        if let J::N(x) = self {
            return vec![*x];
        }
        self.list().iter().map(|x| x.num()).collect()
    }
    pub fn ns(&self, k: &str) -> Vec<f32> {
        self.get(k).nums()
    }
    pub fn over(&self, o: &J) -> J {
        match (self, o) {
            (J::O(a), J::O(b)) => {
                let mut a = a.clone();
                for (k, v) in b {
                    let q = a.get(k).map(|x| x.over(v)).unwrap_or(v.clone());
                    a.insert(k.clone(), q);
                }
                J::O(a)
            }
            (J::L(a), J::L(b)) if a.iter().chain(b).all(|x| x.has("id")) && !b.is_empty() => {
                let mut a = a.clone();
                for v in b {
                    if let Some(x) = a.iter_mut().find(|x| x.s("id") == v.s("id")) {
                        *x = x.over(v);
                    } else {
                        a.push(v.clone());
                    }
                }
                a.retain(|x| !x.is("gone"));
                J::L(a)
            }
            _ => o.clone(),
        }
    }
}
