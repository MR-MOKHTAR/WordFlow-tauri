// Writes latest.json, the file that installed copies of WordFlow read to find a
// new version. It lists each installer with the signature made at build time.
//
//   node scripts/make-update-manifest.mjs <artifact dir> <version> <owner/repo> [notes file]

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const [dir, version, repo, notesFile] = process.argv.slice(2);
if (!dir || !version || !repo) {
  console.error(
    "Usage: make-update-manifest.mjs <artifact dir> <version> <owner/repo> [notes file]",
  );
  process.exit(1);
}

// The first key of each entry names the installer. The second, where there is
// one, is what a copy without an installer reads to learn about new versions.
const INSTALLERS = [
  { suffix: ".AppImage", keys: ["linux-x86_64-appimage", "linux-x86_64"] },
  { suffix: ".deb", keys: ["linux-x86_64-deb"] },
  { suffix: "-setup.exe", keys: ["windows-x86_64-nsis", "windows-x86_64"] },
  { suffix: ".msi", keys: ["windows-x86_64-msi"] },
];

const files = readdirSync(dir, { recursive: true }).map(String);
const platforms = {};

for (const { suffix, keys } of INSTALLERS) {
  const matches = files.filter((file) => file.endsWith(suffix));
  if (matches.length !== 1) {
    console.error(
      `Expected one *${suffix} in ${dir}, found ${matches.length}: ${matches.join(", ")}`,
    );
    process.exit(1);
  }
  const [file] = matches;
  const entry = {
    // Fails when the build made no signature, which would break the update.
    signature: readFileSync(join(dir, `${file}.sig`), "utf8").trim(),
    url: `https://github.com/${repo}/releases/download/v${version}/${encodeURIComponent(basename(file))}`,
  };
  for (const key of keys) platforms[key] = entry;
}

const manifest = {
  version,
  notes: notesFile ? readFileSync(notesFile, "utf8").trim() : "",
  pub_date: new Date().toISOString(),
  platforms,
};

writeFileSync(join(dir, "latest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`latest.json: ${version}, ${Object.keys(platforms).join(", ")}`);
