//! What the interface can ask for: opening and saving Word files, making PDF
//! files, and showing the pictures of both.
//!
//! The app keeps an untouched copy of every Word file that was opened. Saving
//! starts from that copy, which is why nothing gets lost on the way.

use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::{BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::http::{Request, Response, StatusCode, header};
use tauri::{AppHandle, Manager, State};

use crate::pdf::{self, Fonts};
use crate::word::model::{Codec, Look};
use crate::word::numbering::Digits;
use crate::word::styles::DEFAULT_SIZE;
use crate::word::{self, WordDoc, styles, template};

/// The key of documents that did not come from a Word file.
const NEW: &str = "new";
const MEDIA_FOLDER: &str = "media";
/// Formats that LibreOffice turns into a Word file first.
const CONVERTIBLE: [&str; 4] = ["doc", "odt", "rtf", "dot"];

/// Every error has a code, which the interface translates.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase", tag = "code", content = "detail")]
pub enum Failure {
    /// The file is not a Word document, or a damaged one.
    NotWord(String),
    /// Word encrypts files with a password.
    Protected,
    NeedsLibreOffice,
    /// Another program changed the file since it was opened or saved here.
    ChangedOnDisk,
    /// The app's own copy of the opened file is gone.
    SourceMissing,
    Io(String),
    Pdf(String),
}

type Outcome<T> = Result<T, Failure>;

fn io(error: impl ToString) -> Failure {
    Failure::Io(error.to_string())
}

/// Loaded when they are first needed, because looking through the system takes
/// time.
#[derive(Default)]
pub struct PdfFonts(OnceLock<Fonts>);

impl PdfFonts {
    fn load(&self, app: &AppHandle) -> &Fonts {
        self.0.get_or_init(|| Fonts::load(|name| font_file(app, name)))
    }
}

/// The settings of the editor, which a new document takes over.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteLook {
    font: String,
    /// In pixels, as in the editor.
    size: f32,
    /// Language of the interface: `fa`, `ar` or `en`.
    language: String,
}

#[derive(Serialize)]
pub struct OpenedWord {
    key: String,
    name: String,
    /// `None` if the file was converted and has no Word file of its own yet.
    path: Option<String>,
    modified: Option<u64>,
    content: Value,
}

#[derive(Deserialize)]
pub struct SaveRequest {
    path: PathBuf,
    /// `None` for a note that did not come from a Word file.
    key: Option<String>,
    content: Value,
    look: NoteLook,
    /// When the file was last written here; `None` skips the check.
    modified: Option<u64>,
}

#[derive(Deserialize)]
pub struct PdfRequest {
    path: PathBuf,
    key: Option<String>,
    content: Value,
    look: NoteLook,
    title: String,
}

#[tauri::command]
pub async fn open_word(app: AppHandle, path: PathBuf) -> Outcome<OpenedWord> {
    blocking(move || {
        let extension = path.extension().unwrap_or_default().to_string_lossy().to_lowercase();
        let converted = CONVERTIBLE.contains(&extension.as_str());
        let bytes = if converted { convert(&path)? } else { fs::read(&path).map_err(io)? };
        // Old Word files and encrypted ones have the same container.
        if bytes.starts_with(&[0xD0, 0xCF, 0x11, 0xE0]) {
            return Err(Failure::Protected);
        }
        let modified = modified_at(&path);
        let key = new_key(&path, &bytes);
        let doc = WordDoc::read(&key, bytes.clone()).map_err(Failure::NotWord)?;
        let content = word::to_editor(&doc);
        write_file(&source_file(&app, &key)?, &bytes)?;
        Ok(OpenedWord {
            key,
            name: path.file_stem().unwrap_or_default().to_string_lossy().into_owned(),
            path: (!converted).then(|| path.to_string_lossy().into_owned()),
            modified: modified.filter(|_| !converted),
            content,
        })
    })
    .await
}

/// Saves the document and returns the time to pass in with the next save.
#[tauri::command]
pub async fn save_word(app: AppHandle, request: SaveRequest) -> Outcome<Option<u64>> {
    blocking(move || {
        if request.modified.is_some() && request.path.exists() && modified_at(&request.path) != request.modified {
            return Err(Failure::ChangedOnDisk);
        }
        let doc = document(&app, request.key.as_deref(), &request.look)?;
        let media = |name: &str| read_media(&app, name);
        let bytes = word::from_editor(&doc, &request.content, request.look.rtl(), &media).map_err(io)?;
        write_file(&request.path, &bytes)?;
        Ok(modified_at(&request.path))
    })
    .await
}

#[tauri::command]
pub async fn export_pdf(app: AppHandle, request: PdfRequest) -> Outcome<()> {
    blocking(move || {
        let mut doc = document(&app, request.key.as_deref(), &request.look)?;
        let blocks = Codec { key: &doc.key }.doc_from_json(&request.content);
        doc.digits = word::digits_of(&blocks);
        let state: State<PdfFonts> = app.state();
        let fonts = state.load(&app);
        let options = pdf::Options { title: request.title, page_numbers: request.key.is_none() };
        let media = |name: &str| read_media(&app, name);
        let bytes = pdf::render(&doc, &blocks, &options, fonts, &media).map_err(Failure::Pdf)?;
        write_file(&request.path, &bytes)
    })
    .await
}

/// What a Word file gives to text that has no formatting of its own.
#[derive(Serialize)]
pub struct BaseFont {
    font: Option<String>,
    /// In points.
    size: f32,
}

/// The fonts of body text and of the heading levels 1 to 6 in an opened file.
#[tauri::command]
pub async fn word_fonts(app: AppHandle, key: String) -> Outcome<Vec<Option<BaseFont>>> {
    blocking(move || {
        let bytes = fs::read(source_file(&app, &key)?).map_err(|_| Failure::SourceMissing)?;
        let doc = WordDoc::read(&key, bytes).map_err(Failure::NotWord)?;
        let base = |look: Look| BaseFont { font: look.font, size: look.size.unwrap_or(DEFAULT_SIZE) as f32 / 2.0 };
        let looks = doc.styles.base_looks(doc.digits != Digits::Latin);
        Ok(looks.into_iter().map(|look| look.map(base)).collect())
    })
    .await
}

/// The font families that are installed on this computer.
#[tauri::command]
pub async fn system_fonts(app: AppHandle) -> Outcome<Vec<String>> {
    blocking(move || Ok(app.state::<PdfFonts>().load(&app).installed())).await
}

/// When a file was last changed, or `None` if it is gone.
#[tauri::command]
pub fn file_modified(path: PathBuf) -> Option<u64> {
    modified_at(&path)
}

/// Stores a picture that was pasted or inserted and returns its name.
#[tauri::command]
pub async fn store_media(app: AppHandle, extension: String, data: String) -> Outcome<String> {
    use base64::prelude::{BASE64_STANDARD, Engine};
    blocking(move || {
        let bytes = BASE64_STANDARD.decode(data).map_err(io)?;
        let extension: String = extension.chars().filter(char::is_ascii_alphanumeric).collect();
        let mut hasher = DefaultHasher::new();
        bytes.hash(&mut hasher);
        let name = format!("{:016x}.{}", hasher.finish(), extension.to_lowercase());
        write_file(&folder(&app, MEDIA_FOLDER)?.join(&name), &bytes)?;
        Ok(format!("{MEDIA_FOLDER}/{name}"))
    })
    .await
}

/// The keys of all Word files that the app keeps a copy of.
#[tauri::command]
pub fn word_sources(app: AppHandle) -> Outcome<Vec<String>> {
    let files = fs::read_dir(folder(&app, "word")?).map_err(io)?;
    let names = files.flatten().map(|file| file.path());
    Ok(names.filter_map(|path| Some(path.file_stem()?.to_str()?.to_string())).collect())
}

/// Deletes the app's copy of a Word file, not the file of the user.
#[tauri::command]
pub fn forget_word_source(app: AppHandle, key: String) -> Outcome<()> {
    fs::remove_file(source_file(&app, &key)?).map_err(io)
}

/// Answers `wordmedia://localhost/<name>` with a picture.
pub fn serve_media(app: &AppHandle, request: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let name = percent_encoding::percent_decode_str(request.uri().path().trim_start_matches('/'));
    let name = name.decode_utf8_lossy().into_owned();
    let mime = match name.rsplit('.').next().unwrap_or_default().to_lowercase().as_str() {
        "jpg" | "jpeg" => "image/jpeg".to_string(),
        "svg" => "image/svg+xml".to_string(),
        other => format!("image/{other}"),
    };
    let found = read_media(app, &name);
    let status = if found.is_some() { StatusCode::OK } else { StatusCode::NOT_FOUND };
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, mime)
        // The name changes whenever the picture does.
        .header(header::CACHE_CONTROL, "max-age=31536000, immutable")
        .body(found.unwrap_or_default())
        .expect("all headers above are valid")
}

async fn blocking<T: Send + 'static>(work: impl FnOnce() -> Outcome<T> + Send + 'static) -> Outcome<T> {
    tauri::async_runtime::spawn_blocking(work).await.map_err(io)?
}

impl NoteLook {
    fn rtl(&self) -> bool {
        self.language != "en"
    }
}

/// The Word file behind a note, or an empty one with the look of the editor.
fn document(app: &AppHandle, key: Option<&str>, look: &NoteLook) -> Outcome<WordDoc> {
    if let Some(key) = key {
        let bytes = fs::read(source_file(app, key)?).map_err(|_| Failure::SourceMissing)?;
        return WordDoc::read(key, bytes).map_err(Failure::NotWord);
    }
    let empty = template::package(&template::Look {
        font: styles::installed_name(&look.font),
        size: (look.size * 1.5).round().max(2.0) as u32,
        rtl: look.rtl(),
        language: if look.language == "ar" { "ar-SA" } else { "fa-IR" },
    });
    WordDoc::read(NEW, empty.map_err(io)?).map_err(io)
}

fn folder(app: &AppHandle, name: &str) -> Outcome<PathBuf> {
    let path = app.path().app_data_dir().map_err(io)?.join(name);
    fs::create_dir_all(&path).map_err(io)?;
    Ok(path)
}

/// Keys and picture names come back from the interface, so they must not lead
/// out of the app's folder.
fn is_plain(name: &str) -> bool {
    !name.is_empty() && !name.contains("..") && !name.contains(['/', '\\', ':'])
}

fn source_file(app: &AppHandle, key: &str) -> Outcome<PathBuf> {
    if !is_plain(key) {
        return Err(Failure::SourceMissing);
    }
    Ok(folder(app, "word")?.join(format!("{key}.docx")))
}

fn new_key(path: &Path, bytes: &[u8]) -> String {
    let mut hasher = DefaultHasher::new();
    (path, bytes, SystemTime::now()).hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

/// Reads `media/<file>` or `<key>/<part of that Word file>`.
fn read_media(app: &AppHandle, name: &str) -> Option<Vec<u8>> {
    let (owner, rest) = name.split_once('/')?;
    if owner == MEDIA_FOLDER {
        return is_plain(rest).then(|| fs::read(folder(app, MEDIA_FOLDER).ok()?.join(rest)).ok())?;
    }
    // Reads only this one part, since a page can ask for a hundred pictures.
    let file = fs::File::open(source_file(app, owner).ok()?).ok()?;
    let mut archive = zip::ZipArchive::new(BufReader::new(file)).ok()?;
    let mut bytes = Vec::new();
    archive.by_name(rest).ok()?.read_to_end(&mut bytes).ok()?;
    Some(bytes)
}

fn modified_at(path: &Path) -> Option<u64> {
    let time = fs::metadata(path).ok()?.modified().ok()?;
    Some(time.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64)
}

/// Writes next to the target first, so that a full disk or a crash never
/// leaves half a document behind.
fn write_file(path: &Path, bytes: &[u8]) -> Outcome<()> {
    // A link should keep pointing at the file that it points at now.
    let target = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let name = target.file_name().ok_or_else(|| io("the path has no file name"))?;
    let temporary = target.with_file_name(format!(".{}.wordflow", name.to_string_lossy()));
    let result = fs::write(&temporary, bytes).and_then(|()| {
        if let Ok(old) = fs::metadata(&target) {
            fs::set_permissions(&temporary, old.permissions())?;
        }
        fs::rename(&temporary, &target)
    });
    result.map_err(|error| {
        let _ = fs::remove_file(&temporary);
        io(error)
    })
}

/// Has LibreOffice turn an older or foreign format into a Word file.
fn convert(path: &Path) -> Outcome<Vec<u8>> {
    let folder = tempfile::tempdir().map_err(io)?;
    // A profile of its own, because a running LibreOffice locks the usual one.
    let profile = format!("-env:UserInstallation=file://{}/profile", folder.path().display());
    let mut last = Failure::NeedsLibreOffice;
    for program in ["soffice", "libreoffice"] {
        let run = Command::new(program)
            // Inside an AppImage this points at the app's own libraries.
            .env_remove("LD_LIBRARY_PATH")
            .arg(&profile)
            .args(["--headless", "--convert-to", "docx", "--outdir"])
            .arg(folder.path())
            .arg(path)
            .output();
        match run {
            Ok(output) => {
                let name = path.with_extension("docx");
                let made = folder.path().join(name.file_name().unwrap_or_default());
                return fs::read(made)
                    .map_err(|_| Failure::NotWord(String::from_utf8_lossy(&output.stderr).trim().to_string()));
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => last = io(error),
        }
    }
    Err(last)
}

fn font_file(app: &AppHandle, name: &str) -> Option<Vec<u8>> {
    if tauri::is_dev() {
        return fs::read(Path::new(env!("CARGO_MANIFEST_DIR")).join("../public/fonts").join(name)).ok();
    }
    app.asset_resolver().get(format!("fonts/{name}")).map(|asset| asset.bytes)
}
