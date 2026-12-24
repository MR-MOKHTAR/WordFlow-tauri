//! The fonts for PDF files: the ones that ship with the app and the system's.

use std::collections::HashSet;

use typst::foundations::Bytes;
use typst::layout::Abs;
use typst::text::{Font, FontInfo, FontInstance, FontVariant, FontVariations, FontWeight};
use typst_kit::fonts::{self, FontStore};

/// Files under `public/fonts`, with the name that the app uses for the family.
#[rustfmt::skip]
const APP_FONTS: &[(&str, &[&str])] = &[
    (
        "Vazir",
        &["vazir/Vazirmatn-Regular.woff2", "vazir/Vazirmatn-Medium.woff2", "vazir/Vazirmatn-Bold.woff2"],
    ),
    (
        "Shabnam",
        &["shabnam/Shabnam-FD.woff2", "shabnam/Shabnam-Medium-FD.woff2", "shabnam/Shabnam-Bold-FD.woff2"],
    ),
    ("Samim FD", &["samim/Samim-FD.woff2", "samim/Samim-Medium-FD.woff2", "samim/Samim-Bold-FD.woff2"]),
    (
        "IRANSans",
        &["iransanc/IRANSansWeb.woff2", "iransanc/IRANSansWeb_Medium.woff2", "iransanc/IRANSansWeb_Bold.woff2"],
    ),
    (
        "Amiri",
        &["Amiri/Amiri-Regular.ttf", "Amiri/Amiri-Italic.ttf", "Amiri/Amiri-Bold.ttf", "Amiri/Amiri-BoldItalic.ttf"],
    ),
    ("Amiri fa", &["amiri-farsi/amiri-regular.ttf"]),
    ("Al Qalam", &["al-qalam/Al Qalam Quran Majeed Web Regular.ttf"]),
    ("IranNastaliq", &["IranNastaliq/IranNastaliq.ttf"]),
    (
        "Scheherazade New",
        &[
            "ScheherazadeNew/ScheherazadeNew-Regular.ttf",
            "ScheherazadeNew/ScheherazadeNew-Medium.ttf",
            "ScheherazadeNew/ScheherazadeNew-Bold.ttf",
        ],
    ),
    (
        "Noto Naskh Arabic",
        &[
            "Nato-Naskh-Arabic/NotoNaskhArabic-Regular.ttf",
            "Nato-Naskh-Arabic/NotoNaskhArabic-Medium.ttf",
            "Nato-Naskh-Arabic/NotoNaskhArabic-Bold.ttf",
        ],
    ),
    (
        "Noto Kufi Arabic",
        &[
            "NatoKufiArabic/NotoKufiArabic-Regular.ttf",
            "NatoKufiArabic/NotoKufiArabic-Medium.ttf",
            "NatoKufiArabic/NotoKufiArabic-Bold.ttf",
        ],
    ),
];

pub struct Fonts {
    pub store: FontStore,
    /// The families that ship with the app.
    own: HashSet<String>,
}

impl Fonts {
    /// Loads the app's fonts with `load`, which gets a path below `public/fonts`.
    pub fn load(load: impl Fn(&str) -> Option<Vec<u8>>) -> Fonts {
        let mut store = FontStore::new();
        for (family, files) in APP_FONTS {
            for file in *files {
                let Some(bytes) = load(file) else { continue };
                let bytes = if file.ends_with(".woff2") {
                    let Ok(plain) = wuff::decompress_woff2(&bytes) else { continue };
                    plain
                } else {
                    bytes
                };
                for font in Font::iter(Bytes::new(bytes)) {
                    let own = font.info().clone();
                    let named = FontInfo { family: family.to_string(), ..own.clone() };
                    if own.family != *family {
                        store.push((font.clone(), own));
                    }
                    store.push((font, named));
                }
            }
        }
        let own = store.book().families().map(|(name, _)| name.to_string()).collect();
        store.extend(fonts::system());
        Fonts { store, own }
    }

    /// The families that the system has and the app does not bring along.
    pub fn installed(&self) -> Vec<String> {
        let families = self.store.book().families().map(|(name, _)| name);
        families.filter(|name| !self.own.contains(*name)).map(str::to_string).collect()
    }

    pub fn has(&self, family: &str) -> bool {
        self.store.book().contains_family(&family.to_lowercase())
    }

    /// The families to try for a font name, best first. All of them exist.
    pub fn families(&self, wanted: &str) -> Vec<&'static str> {
        let list: &[&str] = match similar(wanted) {
            Kind::Naskh => &["Noto Naskh Arabic", "Amiri", "Vazir"],
            Kind::Nastaliq => &["IranNastaliq", "Noto Naskh Arabic", "Vazir"],
            Kind::Serif => &["Liberation Serif", "Tinos", "Noto Serif", "DejaVu Serif", "Amiri", "Vazir"],
            Kind::Sans => &["Liberation Sans", "Arimo", "Noto Sans", "DejaVu Sans", "Vazir"],
            Kind::Calibri => &["Carlito", "Liberation Sans", "Noto Sans", "DejaVu Sans", "Vazir"],
            Kind::Samim => &["Samim FD", "Vazir"],
            Kind::Other => &["Vazir", "Noto Naskh Arabic", "Amiri"],
        };
        list.iter().copied().filter(|name| self.has(name)).collect()
    }

    fn best(&self, family: &str, variant: FontVariant) -> Option<Font> {
        self.store.font(self.store.book().select(&family.to_lowercase(), variant)?)
    }

    /// Whether the family has no bold face, so that bold must be imitated.
    pub fn lacks_bold(&self, family: &str) -> bool {
        let bold = FontVariant { weight: FontWeight::BOLD, ..Default::default() };
        self.best(family, bold).is_some_and(|font| font.info().variant.weight < FontWeight::from_number(600))
    }

    /// The height of a single-spaced line in Word, relative to the font size.
    pub fn line_height(&self, family: &str) -> f32 {
        self.regular(family).map_or(1.3, |font| {
            let face = font.ttf();
            let hhea = &face.tables().hhea;
            let height = match &face.tables().os2 {
                Some(os2) if os2.use_typographic_metrics() => {
                    i32::from(os2.typographic_ascender()) - i32::from(os2.typographic_descender())
                        + i32::from(os2.typographic_line_gap())
                }
                Some(os2) => {
                    let letters = i32::from(os2.windows_ascender()) - i32::from(os2.windows_descender());
                    let line = i32::from(hhea.ascender) - i32::from(hhea.descender) + i32::from(hhea.line_gap);
                    letters.max(line)
                }
                None => i32::from(hhea.ascender) - i32::from(hhea.descender) + i32::from(hhea.line_gap),
            };
            height as f32 / f32::from(face.units_per_em())
        })
    }

    /// The height that Typst gives a line of this font, relative to its size.
    pub fn drawn_height(&self, family: &str) -> f32 {
        self.regular(family).map_or(1.3, |font| {
            let metrics = font.metrics();
            (metrics.ascender - metrics.descender).get() as f32
        })
    }

    fn regular(&self, family: &str) -> Option<FontInstance> {
        let variant = FontVariant::default();
        Some(self.best(family, variant)?.instantiate(variant, Abs::pt(12.0), &FontVariations::default()))
    }
}

enum Kind {
    Naskh,
    Nastaliq,
    Serif,
    Sans,
    Calibri,
    Samim,
    Other,
}

/// Word files name fonts that Linux rarely has. This finds the closest kind.
fn similar(name: &str) -> Kind {
    let name = name.to_lowercase();
    let any = |parts: &[&str]| parts.iter().any(|part| name.contains(part));
    if any(&["nastaliq", "nasta'liq"]) {
        Kind::Nastaliq
    } else if any(&[
        "nazanin",
        "lotus",
        "mitra",
        "zar",
        "badr",
        "compset",
        "naskh",
        "traditional arabic",
        "simplified arabic",
        "arabic typesetting",
        "sakkal",
        "scheherazade",
        "adobe arabic",
    ]) {
        Kind::Naskh
    } else if any(&["calibri", "aptos", "segoe"]) {
        Kind::Calibri
    } else if any(&["times", "cambria", "georgia", "garamond", "book antiqua", "serif"]) && !name.contains("sans") {
        Kind::Serif
    } else if any(&["arial", "helvetica", "verdana"]) {
        Kind::Sans
    } else if name == "samim" {
        Kind::Samim
    } else {
        Kind::Other
    }
}
