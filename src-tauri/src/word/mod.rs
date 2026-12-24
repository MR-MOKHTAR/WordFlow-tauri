//! Opens Word files, and saves them without losing what the editor cannot show.

mod export;
pub mod import;
pub mod model;
pub mod numbering;
mod package;
pub mod styles;
pub mod template;
pub mod xml;

pub use export::{LoadMedia, bold, split_by_direction};
pub use import::WordDoc;
use model::Codec;

#[cfg(test)]
mod tests;

/// Finds out which digits belong to the text of a document.
pub fn digits_of(blocks: &[model::Block]) -> numbering::Digits {
    let mut texts = Vec::new();
    model::visit_paras(blocks, &mut |para| texts.push(para.text()));
    numbering::Digits::of(texts.iter().map(String::as_str))
}

/// Reads a Word file and returns it as the editor's JSON.
pub fn to_editor(doc: &WordDoc) -> serde_json::Value {
    Codec { key: &doc.key }.doc_to_json(&doc.import().blocks)
}

/// Writes the editor's JSON into the Word file it came from.
pub fn from_editor(doc: &WordDoc, content: &serde_json::Value, rtl: bool, media: LoadMedia) -> Result<Vec<u8>, String> {
    let blocks = Codec { key: &doc.key }.doc_from_json(content);
    export::save(doc, &blocks, rtl, media)
}
