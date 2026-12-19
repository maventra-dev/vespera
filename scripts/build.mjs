// Dependency-free reproducible build: stage runtime allowlist to dist/unpacked + zip to dist/.
// Only files shipped in the extension; README/LICENSE/assets/.git etc. are excluded.
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, copyFileSync, readdirSync, renameSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(path.join(root, "manifest.json"), "utf8"));
const version = manifest.version;
const FILES = ["manifest.json", "background.js", "content.js", "engine.js", "popup.html", "popup.css", "popup.js",
  "icons/icon16.png", "icons/icon48.png", "icons/icon128.png"];
for (const f of FILES) if (!existsSync(path.join(root, f))) { console.error(`missing: ${f}`); process.exit(1); }

// CRC32 (IEEE) table
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function dosTime(d) {
  const dosT = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((Math.floor(d.getSeconds() / 2)) & 31);
  const dosD = (((Math.max(1980, d.getFullYear()) - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
  return [dosT, dosD];
}

const staged = path.join(root, "dist", "unpacked");
rmSync(staged, { recursive: true, force: true });
let totalRaw = 0;
const entries = [];
for (const f of FILES) {
  const dest = path.join(staged, f);
  mkdirSync(path.dirname(dest), { recursive: true });
  copyFileSync(path.join(root, f), dest);
  const data = readFileSync(path.join(root, f));
  totalRaw += data.length;
  entries.push({ name: f, data, crc: crc32(data), compressed: deflateRawSync(data, { level: 9 }) });
}

// ZIP (deflate) with local + central headers
const chunks = [], central = [];
let offset = 0;
for (const e of entries) {
  const [dosT, dosD] = dosTime(new Date());
  const nameBuf = Buffer.from(e.name, "utf8");
  const lh = Buffer.alloc(30);
  lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x800, 6);
  lh.writeUInt16LE(8, 8); lh.writeUInt16LE(dosT, 10); lh.writeUInt16LE(dosD, 12);
  lh.writeUInt32LE(e.crc, 14); lh.writeUInt32LE(e.compressed.length, 18); lh.writeUInt32LE(e.data.length, 22);
  lh.writeUInt16LE(nameBuf.length, 26);
  chunks.push(lh, nameBuf, e.compressed);
  const ch = Buffer.alloc(46);
  ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x800, 8);
  ch.writeUInt16LE(8, 10); ch.writeUInt16LE(dosT, 12); ch.writeUInt16LE(dosD, 14);
  ch.writeUInt32LE(e.crc, 16); ch.writeUInt32LE(e.compressed.length, 20); ch.writeUInt32LE(e.data.length, 24);
  ch.writeUInt16LE(nameBuf.length, 28); ch.writeUInt32LE(offset, 42);
  central.push(Buffer.concat([ch, nameBuf]));
  offset += lh.length + nameBuf.length + e.compressed.length;
}
const centralBuf = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
end.writeUInt32LE(centralBuf.length, 12); end.writeUInt32LE(offset, 16);
const zipBuf = Buffer.concat([...chunks, centralBuf, end]);

const distDir = path.join(root, "dist");
mkdirSync(distDir, { recursive: true });
const zipName = `vespera-v${version}-chrome-mv3.zip`;
const zipPath = path.join(distDir, zipName);
const tmpPath = zipPath + ".tmp";
writeFileSync(tmpPath, zipBuf);
renameSync(tmpPath, zipPath);

// Prune stale release zips (older versions) from build output
let pruned = 0;
for (const f of readdirSync(distDir)) {
  if (/^vespera-v[\d.]+-chrome-mv3\.zip$/.test(f) && f !== zipName) { rmSync(path.join(distDir, f)); pruned++; }
}
console.log(`build: ${FILES.length} files, raw ${totalRaw} B -> ${zipName} ${zipBuf.length} B (pruned ${pruned} stale zips)`);
console.log(`staged: dist/unpacked/`);
