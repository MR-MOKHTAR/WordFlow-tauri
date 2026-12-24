//! The zip container of a Word file: its parts, relationships and content types.

use std::collections::BTreeMap;
use std::io::{Cursor, Read, Write};
use std::sync::Arc;

use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use super::xml::{Document, Element, Node};

const CONTENT_TYPES: &str = "[Content_Types].xml";

#[derive(Clone)]
pub struct Package {
    bytes: Arc<Vec<u8>>,
    /// Path of the main document part, usually `word/document.xml`.
    pub main: String,
    /// Parts that were added or rewritten since the file was read.
    changed: BTreeMap<String, Vec<u8>>,
}

#[derive(Debug, Clone)]
pub struct Relationship {
    pub id: String,
    pub kind: String,
    pub target: String,
    pub external: bool,
}

impl Package {
    pub fn read(bytes: Vec<u8>) -> Result<Package, String> {
        let mut package = Package { bytes: Arc::new(bytes), main: String::new(), changed: BTreeMap::new() };
        // Also proves that the bytes are a zip archive.
        package.archive()?;
        package.main = package
            .relationships("")
            .into_iter()
            .find(|rel| rel.kind == "officeDocument")
            .map(|rel| rel.target)
            .ok_or("this is not a Word document")?;
        Ok(package)
    }

    fn archive(&self) -> Result<ZipArchive<Cursor<&[u8]>>, String> {
        ZipArchive::new(Cursor::new(self.bytes.as_slice())).map_err(|e| e.to_string())
    }

    pub fn part(&self, name: &str) -> Option<Vec<u8>> {
        if let Some(bytes) = self.changed.get(name) {
            return Some(bytes.clone());
        }
        let mut archive = self.archive().ok()?;
        let mut file = archive.by_name(name).ok()?;
        let mut bytes = Vec::with_capacity(file.size() as usize);
        file.read_to_end(&mut bytes).ok()?;
        Some(bytes)
    }

    pub fn xml(&self, name: &str) -> Option<Document> {
        Document::parse(&self.part(name)?).ok()
    }

    pub fn set_part(&mut self, name: &str, bytes: Vec<u8>) {
        self.changed.insert(name.to_string(), bytes);
    }

    /// The relationships of a part, with targets resolved to part names. The
    /// empty name stands for the package itself.
    pub fn relationships(&self, part: &str) -> Vec<Relationship> {
        let Some(doc) = self.xml(&rels_name(part)) else {
            return Vec::new();
        };
        doc.root
            .elements()
            .filter_map(|el| {
                let external = el.attr("TargetMode").as_deref() == Some("External");
                let target = el.attr("Target")?;
                Some(Relationship {
                    id: el.attr("Id")?,
                    // Strict and transitional files use different prefixes.
                    kind: el.attr("Type")?.rsplit('/').next()?.to_string(),
                    target: if external { target } else { resolve(part, &target) },
                    external,
                })
            })
            .collect()
    }

    /// The part that the main document links to with this relationship kind.
    pub fn related(&self, kind: &str) -> Option<String> {
        self.relationships(&self.main).into_iter().find(|rel| rel.kind == kind && !rel.external).map(|rel| rel.target)
    }

    /// Adds a relationship to the main document and returns its id.
    pub fn add_relationship(&mut self, kind: &str, target: &str, external: bool) -> String {
        let name = rels_name(&self.main);
        let mut doc = self.xml(&name).unwrap_or_else(|| {
            Document::parse(
                b"<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n<Relationships \
                  xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\"/>",
            )
            .expect("the literal above is well-formed")
        });
        let taken: Vec<String> = doc.root.elements().filter_map(|el| el.attr("Id")).collect();
        let id = (1..)
            .map(|n| format!("rId{n}"))
            .find(|id| !taken.contains(id))
            .expect("an unbounded range always has a free number");
        let mut rel = Element::new("Relationship")
            .with_attr("Id", &id)
            .with_attr("Type", &format!("http://schemas.openxmlformats.org/officeDocument/2006/relationships/{kind}"))
            .with_attr("Target", target);
        if external {
            rel.set_attr("TargetMode", "External");
        }
        doc.root.children.push(Node::Element(rel));
        self.set_part(&name, doc.to_bytes());
        id
    }

    /// Stores a picture in the package and returns its relationship id.
    pub fn add_image(&mut self, bytes: Vec<u8>, extension: &str) -> String {
        let folder = folder_of(&self.main);
        let file = (1..)
            .map(|n| format!("media/wordflow{n}.{extension}"))
            .find(|file| self.part(&format!("{folder}{file}")).is_none())
            .expect("an unbounded range always has a free number");
        self.set_part(&format!("{folder}{file}"), bytes);
        let mime = match extension {
            "jpg" | "jpeg" => "image/jpeg".to_string(),
            "svg" => "image/svg+xml".to_string(),
            other => format!("image/{other}"),
        };
        self.edit_content_types(|root| {
            let known = root.elements().any(|el| {
                el.name == "Default" && el.attr("Extension").is_some_and(|e| e.eq_ignore_ascii_case(extension))
            });
            if !known {
                let default = Element::new("Default").with_attr("Extension", extension).with_attr("ContentType", &mime);
                root.children.insert(0, Node::Element(default));
            }
        });
        self.add_relationship("image", &file, false)
    }

    /// Adds an XML part next to the main document and links to it.
    pub fn add_part(&mut self, file: &str, kind: &str, content_type: &str, bytes: Vec<u8>) -> String {
        let name = format!("{}{file}", folder_of(&self.main));
        self.set_part(&name, bytes);
        self.edit_content_types(|root| {
            let entry = Element::new("Override")
                .with_attr("PartName", &format!("/{name}"))
                .with_attr("ContentType", content_type);
            root.children.push(Node::Element(entry));
        });
        self.add_relationship(kind, file, false);
        name
    }

    fn edit_content_types(&mut self, edit: impl FnOnce(&mut Element)) {
        if let Some(mut doc) = self.xml(CONTENT_TYPES) {
            edit(&mut doc.root);
            self.set_part(CONTENT_TYPES, doc.to_bytes());
        }
    }

    /// Writes the package. Parts that did not change are copied as they are.
    pub fn write(&self) -> Result<Vec<u8>, String> {
        let mut archive = self.archive()?;
        let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
        let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        let mut pending = self.changed.clone();
        for index in 0..archive.len() {
            let file = archive.by_index_raw(index).map_err(|e| e.to_string())?;
            let name = file.name().map_err(|e| e.to_string())?.into_owned();
            match pending.remove(&name) {
                Some(bytes) => {
                    writer.start_file(name, options).map_err(|e| e.to_string())?;
                    writer.write_all(&bytes).map_err(|e| e.to_string())?;
                }
                None => writer.raw_copy_file(file).map_err(|e| e.to_string())?,
            }
        }
        for (name, bytes) in pending {
            writer.start_file(name, options).map_err(|e| e.to_string())?;
            writer.write_all(&bytes).map_err(|e| e.to_string())?;
        }
        Ok(writer.finish().map_err(|e| e.to_string())?.into_inner())
    }
}

/// Builds a package from scratch out of `(name, content)` pairs.
pub fn build(parts: &[(&str, String)]) -> Result<Vec<u8>, String> {
    let mut writer = ZipWriter::new(Cursor::new(Vec::new()));
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    for (name, content) in parts {
        writer.start_file(*name, options).map_err(|e| e.to_string())?;
        writer.write_all(content.as_bytes()).map_err(|e| e.to_string())?;
    }
    Ok(writer.finish().map_err(|e| e.to_string())?.into_inner())
}

/// The folder of a part, with a trailing slash unless it is the package root.
fn folder_of(part: &str) -> &str {
    part.rfind('/').map_or("", |at| &part[..=at])
}

fn rels_name(part: &str) -> String {
    let folder = folder_of(part);
    format!("{folder}_rels/{}.rels", &part[folder.len()..])
}

fn resolve(part: &str, target: &str) -> String {
    if let Some(absolute) = target.strip_prefix('/') {
        return absolute.to_string();
    }
    let mut path: Vec<&str> = folder_of(part).split('/').filter(|s| !s.is_empty()).collect();
    for segment in target.split('/') {
        match segment {
            "" | "." => {}
            ".." => {
                path.pop();
            }
            name => path.push(name),
        }
    }
    path.join("/")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_targets_against_the_part() {
        assert_eq!(resolve("word/document.xml", "media/a.png"), "word/media/a.png");
        assert_eq!(resolve("word/document.xml", "../custom/a.xml"), "custom/a.xml");
        assert_eq!(resolve("word/document.xml", "/word/styles.xml"), "word/styles.xml");
        assert_eq!(resolve("", "word/document.xml"), "word/document.xml");
        assert_eq!(rels_name(""), "_rels/.rels");
        assert_eq!(rels_name("word/document.xml"), "word/_rels/document.xml.rels");
    }
}
