//! A small XML tree that writes back exactly what it read.
//!
//! Attribute values and text are kept in their escaped form, so an element that
//! nobody touched is serialised to the same characters it was parsed from. Every
//! element gets a number: its position in document order. The editor stores that
//! number, which is how an edited paragraph finds its way back to its source.

use quick_xml::Reader;
use quick_xml::events::{BytesStart, Event};

#[derive(Debug, Clone, PartialEq)]
pub enum Node {
    Element(Element),
    /// Escaped character data.
    Text(String),
    /// Comments, processing instructions and CDATA, kept verbatim.
    Raw(String),
}

#[derive(Debug, Clone, Default)]
pub struct Element {
    pub name: String,
    /// Names with their escaped values, in source order.
    pub attrs: Vec<(String, String)>,
    pub children: Vec<Node>,
    /// Position in document order; `0` is the root and also marks new elements.
    pub id: u32,
}

/// Two elements are equal when they serialise to the same XML.
impl PartialEq for Element {
    fn eq(&self, other: &Self) -> bool {
        self.name == other.name && self.attrs == other.attrs && self.children == other.children
    }
}

pub struct Document {
    /// Everything before the root element, such as the XML declaration.
    prolog: String,
    pub root: Element,
}

impl Element {
    pub fn new(name: &str) -> Self {
        Element { name: name.to_string(), ..Default::default() }
    }

    pub fn with_attr(mut self, name: &str, value: &str) -> Self {
        self.set_attr(name, value);
        self
    }

    pub fn with_child(mut self, child: Element) -> Self {
        self.children.push(Node::Element(child));
        self
    }

    pub fn with_text(mut self, text: &str) -> Self {
        self.children.push(Node::Text(escape(text)));
        self
    }

    pub fn attr(&self, name: &str) -> Option<String> {
        self.attrs.iter().find(|(n, _)| n == name).map(|(_, v)| unescape(v))
    }

    pub fn set_attr(&mut self, name: &str, value: &str) {
        let value = escape(value);
        match self.attrs.iter_mut().find(|(n, _)| n == name) {
            Some(attr) => attr.1 = value,
            None => self.attrs.push((name.to_string(), value)),
        }
    }

    pub fn remove_attr(&mut self, name: &str) {
        self.attrs.retain(|(n, _)| n != name);
    }

    pub fn elements(&self) -> impl DoubleEndedIterator<Item = &Element> {
        self.children.iter().filter_map(|node| match node {
            Node::Element(el) => Some(el),
            _ => None,
        })
    }

    pub fn elements_mut(&mut self) -> impl DoubleEndedIterator<Item = &mut Element> {
        self.children.iter_mut().filter_map(|node| match node {
            Node::Element(el) => Some(el),
            _ => None,
        })
    }

    pub fn child(&self, name: &str) -> Option<&Element> {
        self.elements().find(|el| el.name == name)
    }

    pub fn child_mut(&mut self, name: &str) -> Option<&mut Element> {
        self.elements_mut().find(|el| el.name == name)
    }

    /// The `w:val` attribute of a direct child.
    pub fn child_val(&self, name: &str) -> Option<String> {
        self.child(name).and_then(|el| el.attr("w:val"))
    }

    pub fn remove_children(&mut self, name: &str) {
        self.children.retain(|node| !matches!(node, Node::Element(el) if el.name == name));
    }

    /// Looks for the first descendant with this name, in document order.
    pub fn find(&self, name: &str) -> Option<&Element> {
        self.elements().find_map(|el| if el.name == name { Some(el) } else { el.find(name) })
    }

    pub fn find_mut(&mut self, name: &str) -> Option<&mut Element> {
        for el in self.elements_mut() {
            if el.name == name {
                return Some(el);
            }
            if let Some(found) = el.find_mut(name) {
                return Some(found);
            }
        }
        None
    }

    /// Calls `f` for this element and all of its descendants.
    pub fn walk<'a>(&'a self, f: &mut impl FnMut(&'a Element)) {
        f(self);
        for el in self.elements() {
            el.walk(f);
        }
    }

    pub fn walk_mut(&mut self, f: &mut impl FnMut(&mut Element)) {
        f(self);
        for el in self.elements_mut() {
            el.walk_mut(f);
        }
    }

    /// The unescaped character data directly inside this element.
    pub fn text(&self) -> String {
        self.children
            .iter()
            .filter_map(|node| match node {
                Node::Text(text) => Some(unescape(text)),
                _ => None,
            })
            .collect()
    }

    /// Puts `child` where `order` says it belongs, replacing one of the same
    /// name. Word rejects some files whose properties are out of order.
    pub fn put_ordered(&mut self, child: Element, order: &[&str]) {
        let rank = |name: &str| order.iter().position(|n| *n == name).unwrap_or(order.len());
        if let Some(existing) = self.child_mut(&child.name) {
            *existing = child;
            return;
        }
        let own = rank(&child.name);
        let at = self
            .children
            .iter()
            .position(|node| matches!(node, Node::Element(el) if rank(&el.name) > own))
            .unwrap_or(self.children.len());
        self.children.insert(at, Node::Element(child));
    }

    pub fn to_xml(&self) -> String {
        let mut out = String::new();
        self.write(&mut out);
        out
    }

    fn write(&self, out: &mut String) {
        out.push('<');
        out.push_str(&self.name);
        for (name, value) in &self.attrs {
            out.push(' ');
            out.push_str(name);
            out.push_str("=\"");
            out.push_str(value);
            out.push('"');
        }
        if self.children.is_empty() {
            out.push_str("/>");
            return;
        }
        out.push('>');
        for node in &self.children {
            match node {
                Node::Element(el) => el.write(out),
                Node::Text(text) | Node::Raw(text) => out.push_str(text),
            }
        }
        out.push_str("</");
        out.push_str(&self.name);
        out.push('>');
    }
}

impl Document {
    pub fn parse(bytes: &[u8]) -> Result<Document, String> {
        let source = decode(bytes)?;
        let mut reader = Reader::from_str(&source);
        let mut prolog = String::new();
        let mut stack: Vec<Element> = Vec::new();
        let mut root: Option<Element> = None;
        let mut next_id = 0;

        loop {
            let start = reader.buffer_position() as usize;
            let event = reader.read_event().map_err(|e| e.to_string())?;
            let raw = &source[start..reader.buffer_position() as usize];
            match event {
                Event::Eof => break,
                Event::Start(tag) => {
                    stack.push(open(&tag, &mut next_id)?);
                }
                Event::Empty(tag) => {
                    let el = open(&tag, &mut next_id)?;
                    close(el, &mut stack, &mut root);
                }
                Event::End(_) => {
                    let el = stack.pop().ok_or("unexpected closing tag")?;
                    close(el, &mut stack, &mut root);
                }
                Event::Text(_) | Event::GeneralRef(_) => {
                    if let Some(parent) = stack.last_mut() {
                        // An entity splits the text around it; keep it in one piece.
                        match parent.children.last_mut() {
                            Some(Node::Text(text)) => text.push_str(raw),
                            _ => parent.children.push(Node::Text(raw.to_string())),
                        }
                    } else if root.is_none() {
                        prolog.push_str(raw);
                    }
                }
                Event::CData(_) | Event::Comment(_) | Event::PI(_) => match stack.last_mut() {
                    Some(parent) => parent.children.push(Node::Raw(raw.to_string())),
                    None if root.is_none() => prolog.push_str(raw),
                    None => {}
                },
                Event::Decl(_) | Event::DocType(_) => prolog.push_str(raw),
            }
        }

        match root {
            Some(root) if stack.is_empty() => Ok(Document { prolog, root }),
            _ => Err("the XML ends too early".into()),
        }
    }

    /// The same document with another root element.
    pub fn with_root(&self, root: Element) -> Document {
        Document { prolog: self.prolog.clone(), root }
    }

    pub fn to_bytes(&self) -> Vec<u8> {
        let mut out = self.prolog.clone();
        self.root.write(&mut out);
        out.into_bytes()
    }
}

fn decode(bytes: &[u8]) -> Result<String, String> {
    let utf16 = |unit: fn([u8; 2]) -> u16| {
        let units: Vec<u16> = bytes[2..].chunks_exact(2).map(|b| unit([b[0], b[1]])).collect();
        // The declaration would name the old encoding, so drop it with the BOM.
        String::from_utf16(&units).map(|text| match text.find("?>") {
            Some(end) if text.starts_with("<?xml") => {
                format!("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>{}", &text[end + 2..])
            }
            _ => text,
        })
    };
    match bytes {
        [0xEF, 0xBB, 0xBF, rest @ ..] => String::from_utf8(rest.to_vec()).map_err(|e| e.to_string()),
        [0xFF, 0xFE, ..] => utf16(u16::from_le_bytes).map_err(|e| e.to_string()),
        [0xFE, 0xFF, ..] => utf16(u16::from_be_bytes).map_err(|e| e.to_string()),
        _ => String::from_utf8(bytes.to_vec()).map_err(|e| e.to_string()),
    }
}

fn open(tag: &BytesStart, next_id: &mut u32) -> Result<Element, String> {
    let mut el = Element::new(tag.name().as_ref());
    el.id = *next_id;
    *next_id += 1;
    for attr in tag.attributes().with_checks(false) {
        let attr = attr.map_err(|e| e.to_string())?;
        // The writer always uses double quotes, so a bare one must be escaped.
        let value = attr.value.replace('"', "&quot;");
        el.attrs.push((attr.key.as_ref().to_string(), value));
    }
    Ok(el)
}

fn close(el: Element, stack: &mut [Element], root: &mut Option<Element>) {
    match stack.last_mut() {
        Some(parent) => parent.children.push(Node::Element(el)),
        None => *root = Some(el),
    }
}

pub fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            // XML 1.0 has no way to write the other control characters.
            c if c < ' ' && !matches!(c, '\t' | '\n' | '\r') => {}
            c => out.push(c),
        }
    }
    out
}

pub fn unescape(text: &str) -> String {
    if !text.contains('&') {
        return text.to_string();
    }
    quick_xml::escape::unescape(text).map(|t| t.into_owned()).unwrap_or_else(|_| text.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_back_what_it_read() {
        let source = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\r\n<w:a xmlns:w=\"x\" t='1'><!-- c --><w:b/>\
                      <w:t xml:space=\"preserve\"> a &amp; b &#x200C;سلام </w:t></w:a>";
        let doc = Document::parse(source.as_bytes()).unwrap();
        let written = String::from_utf8(doc.to_bytes()).unwrap();
        assert_eq!(written, source.replace("'1'", "\"1\""));
        assert_eq!(doc.root.child("w:t").unwrap().text(), " a & b \u{200c}سلام ");
    }

    #[test]
    fn numbers_elements_in_document_order() {
        let doc = Document::parse(b"<a><b><c/></b><d/></a>").unwrap();
        let mut ids = Vec::new();
        doc.root.walk(&mut |el| ids.push((el.name.clone(), el.id)));
        let expected = [("a", 0), ("b", 1), ("c", 2), ("d", 3)];
        assert!(ids.iter().map(|(n, i)| (n.as_str(), *i)).eq(expected));
    }
}
