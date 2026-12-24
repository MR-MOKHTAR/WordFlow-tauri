//! Makes PDF files with Typst.

mod fonts;
mod markup;

pub use fonts::Fonts;

use typst::diag::{FileError, FileResult};
use typst::foundations::{Bytes, Datetime, Duration};
use typst::syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World};
use typst_layout::PagedDocument;
use typst_pdf::PdfOptions;

use crate::word::model::Block;
use crate::word::{LoadMedia, WordDoc};

/// Lays out `blocks` with the page, styles and notes of `doc`.
pub fn render(
    doc: &WordDoc,
    blocks: &[Block],
    options: &Options,
    fonts: &Fonts,
    media: LoadMedia,
) -> Result<Vec<u8>, String> {
    let (text, files) = markup::write(doc, blocks, options, fonts, media);
    let world = PdfWorld {
        library: LazyHash::new(Library::default()),
        source: Source::new(file_id("main.typ"), text),
        files,
        fonts,
    };
    let first = |errors: &[typst::diag::SourceDiagnostic]| {
        errors.first().map_or_else(|| "unknown error".to_string(), |error| error.message.to_string())
    };
    let result = typst::compile::<PagedDocument>(&world).output;
    let pdf = result.and_then(|document| typst_pdf::pdf(&document, &PdfOptions::default()));
    // Typst remembers its work to be faster next time, which costs memory.
    typst::comemo::evict(0);
    pdf.map_err(|errors| first(&errors))
}

pub struct Options {
    pub title: String,
    /// Puts a number on every page of a document that has no footer.
    pub page_numbers: bool,
}

struct PdfWorld<'a> {
    library: LazyHash<Library>,
    source: Source,
    files: Vec<Bytes>,
    fonts: &'a Fonts,
}

fn file_id(name: &str) -> FileId {
    let path = VirtualPath::new(name).expect("the names below are plain file names");
    RootedPath::new(VirtualRoot::Project, path).intern()
}

fn image_name(index: usize) -> String {
    format!("image{index}")
}

impl World for PdfWorld<'_> {
    fn library(&self) -> &LazyHash<Library> {
        &self.library
    }

    fn book(&self) -> &LazyHash<FontBook> {
        self.fonts.store.book()
    }

    fn main(&self) -> FileId {
        self.source.id()
    }

    fn source(&self, id: FileId) -> FileResult<Source> {
        if id == self.source.id() {
            return Ok(self.source.clone());
        }
        Err(FileError::NotSource)
    }

    fn file(&self, id: FileId) -> FileResult<Bytes> {
        let index = (0..self.files.len()).find(|index| file_id(&image_name(*index)) == id);
        index.map(|index| self.files[index].clone()).ok_or(FileError::AccessDenied)
    }

    fn font(&self, index: usize) -> Option<Font> {
        self.fonts.store.font(index)
    }

    fn today(&self, _offset: Option<Duration>) -> Option<Datetime> {
        None
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::word::model::Codec;
    use crate::word::{digits_of, template};

    fn fonts() -> Fonts {
        let folder = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../public/fonts");
        Fonts::load(|name| std::fs::read(folder.join(name)).ok())
    }

    fn pages(pdf: &[u8]) -> usize {
        let marker = b"/Type/Page/";
        let spaced = b"/Type /Page\n";
        pdf.windows(marker.len()).filter(|part| part == marker).count()
            + pdf.windows(spaced.len()).filter(|part| part == spaced).count()
    }

    #[test]
    fn knows_the_fonts_of_the_app_from_installed_ones() {
        let fonts = fonts();
        let installed = fonts.installed();
        for own in ["Vazir", "Vazirmatn", "Samim FD"] {
            assert!(fonts.has(own), "{own}");
            assert!(!installed.iter().any(|name| name == own), "{own}");
        }
        assert_eq!(fonts.families("Samim").first(), Some(&"Samim FD"));
    }

    #[test]
    fn a_word_file_becomes_a_pdf() {
        let bytes = include_bytes!("../../tests/fixtures/sample.docx").to_vec();
        let doc = WordDoc::read("k1", bytes).unwrap();
        let blocks = doc.import().blocks;
        let options = Options { title: "نمونه".into(), page_numbers: false };
        let pdf = render(&doc, &blocks, &options, &fonts(), &|_| None).unwrap();
        assert!(pdf.starts_with(b"%PDF"));
        // A landscape section follows the upright one.
        assert!(pages(&pdf) >= 2, "{} pages", pages(&pdf));
    }

    #[test]
    fn any_text_and_a_broken_picture_are_fine() {
        let look = template::Look { font: "Vazirmatn", size: 24, rtl: true, language: "fa-IR" };
        let mut doc = WordDoc::read("new", template::package(&look).unwrap()).unwrap();
        let odd = "#let x = \"1\" \\ $a_b$ *b* <c> @d // e \u{0007} {[(";
        let text = |text: &str, marks: serde_json::Value| json!({ "type": "text", "text": text, "marks": marks });
        let item =
            json!({ "type": "listItem", "content": [{ "type": "paragraph", "content": [text(odd, json!([]))] }] });
        let cell = json!({ "type": "tableHeader", "content": [{ "type": "paragraph" }] });
        let content = json!({ "type": "doc", "content": [
            { "type": "heading", "attrs": { "level": 1 }, "content": [text(odd, json!([]))] },
            { "type": "paragraph", "content": [
                text(odd, json!([{ "type": "link", "attrs": { "href": "#missing" } }])),
                { "type": "image", "attrs": { "media": "media/bad.png", "width": 10, "height": 10, "alt": odd } },
                { "type": "pageBreak" },
                text("سلام", json!([{ "type": "bold" }, { "type": "superscript" }, { "type": "highlight" }])),
            ] },
            { "type": "orderedList", "attrs": { "start": 9 }, "content": [item, item] },
            { "type": "table", "content": [{ "type": "tableRow", "content": [cell, cell] }] },
            { "type": "horizontalRule" },
        ]});
        let blocks = Codec { key: "new" }.doc_from_json(&content);
        doc.digits = digits_of(&blocks);
        let options = Options { title: odd.into(), page_numbers: true };
        render(&doc, &blocks, &options, &fonts(), &|_| Some(b"not a picture".to_vec())).unwrap();
    }
}
