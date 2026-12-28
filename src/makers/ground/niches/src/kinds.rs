#[derive(Clone, Copy, PartialEq, Eq, Debug, Hash)]
pub enum Layer {
    Tree,
    Shrub,
    Herb,
    Moss,
    Litter,
    Fungus,
    Sitter,
    Film,
    Sea,
}
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum On {
    Soil,
    Rock,
    Bark,
    Wood,
    Water,
    Snow,
    Hot,
    Sea,
}
#[derive(Clone, Copy, Debug)]
pub struct Want {
    pub b: f32,
    pub t: f32,
}
#[derive(Clone, Debug)]
pub struct Kind {
    pub name: String,
    pub layer: Layer,
    pub on: On,
    pub t: Want,
    pub l: Want,
    pub f: Want,
    pub r: Want,
    pub n: Want,
    pub salt: f32,
    pub cold: f32,
    pub hum: f32,
    pub met: f32,
    pub gyp: f32,
    pub snow: f32,
    pub wind: f32,
    pub fire: f32,
    pub st: f32,
    pub c: f32,
    pub h: f32,
    pub rad: f32,
    pub clump: f32,
    pub life: f32,
    pub heat: Want,
    pub shape: String,
    pub scale: f32,
    pub src: char,
}
const ANY: Want = Want { b: 0.0, t: f32::INFINITY };
fn want(s: &str) -> Want {
    if s == "-" {
        return ANY;
    }
    let (a, b) = s.split_once(':').unwrap_or((s, "2"));
    Want {
        b: a.parse().expect("nonempty ranges in kinds.tsv have numeric bounds"),
        t: b.parse().expect("nonempty ranges in kinds.tsv have numeric bounds"),
    }
}
fn num(s: &str, d: f32) -> f32 {
    if s == "-" {
        d
    } else {
        s.parse().expect("the non-placeholder columns of kinds.tsv are numeric")
    }
}
pub fn parse(txt: &str) -> Vec<Kind> {
    txt.lines()
        .filter(|l| !l.is_empty() && !l.starts_with('#'))
        .skip(1)
        .map(|l| {
            let w: Vec<&str> = l.split('\t').collect();
            assert_eq!(w.len(), 26, "{l}");
            let layer = layer(w[1]).expect("kinds.tsv uses declared Layer values");
            let on = on(w[2]).expect("kinds.tsv uses declared On values");
            Kind {
                name: w[0].into(),
                layer,
                on,
                t: want(w[3]),
                l: want(w[4]),
                f: want(w[5]),
                r: want(w[6]),
                n: want(w[7]),
                salt: num(w[8], 9.0),
                cold: num(w[9], -99.0),
                hum: num(w[10], 0.0),
                met: num(w[11], 1.0),
                gyp: num(w[12], 1.0),
                snow: num(w[13], 12.0),
                wind: num(w[14], 1.0),
                fire: num(w[15], 0.0),
                st: num(w[16], 0.5),
                c: num(w[17], 0.5),
                h: num(w[18], 0.1),
                rad: num(w[19], 0.1),
                clump: num(w[20], 5.0),
                life: num(w[21], 10.0),
                heat: want(w[22]),
                shape: w[23].into(),
                scale: num(w[24], 1.0),
                src: w[25].chars().next().expect("each kind in kinds.tsv has a source code"),
            }
        })
        .collect()
}
pub fn all() -> &'static [Kind] {
    static K: std::sync::OnceLock<Vec<Kind>> = std::sync::OnceLock::new();
    K.get_or_init(|| parse(include_str!("../kinds.tsv")))
}
pub fn id(name: &str) -> usize {
    all().iter().position(|k| k.name == name).expect("built-in records refer to names in kinds.tsv")
}
pub fn of(l: Layer) -> &'static [usize] {
    static L: std::sync::OnceLock<Vec<Vec<usize>>> = std::sync::OnceLock::new();
    &L.get_or_init(|| {
        (0..9).map(|q| all().iter().enumerate().filter(|(_, k)| k.layer as usize == q).map(|x| x.0).collect()).collect()
    })[l as usize]
}

fn layer(name: &str) -> Option<Layer> {
    Some(match name {
        "tree" => Layer::Tree,
        "shrub" => Layer::Shrub,
        "herb" => Layer::Herb,
        "moss" => Layer::Moss,
        "litter" => Layer::Litter,
        "fungus" => Layer::Fungus,
        "sitter" => Layer::Sitter,
        "film" => Layer::Film,
        "sea" => Layer::Sea,
        _ => return None,
    })
}

fn on(name: &str) -> Option<On> {
    Some(match name {
        "soil" => On::Soil,
        "rock" => On::Rock,
        "bark" => On::Bark,
        "wood" => On::Wood,
        "water" => On::Water,
        "snow" => On::Snow,
        "hot" => On::Hot,
        "sea" => On::Sea,
        _ => return None,
    })
}
