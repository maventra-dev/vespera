// Dependency-free validation: JS syntax, manifest refs, icon sizes, version sync, secret scan.
import { readFileSync, existsSync } from "node:fs";
import { execSync } from "node:child_process";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let passed = 0, failed = 0;
const ok = (name, cond, extra = "") => { cond ? passed++ : failed++; console.log(`${cond ? "PASS" : "FAIL"} ${name}${extra ? " — " + extra : ""}`); };

// Manifest parses and version is well-formed
let manifest = null;
try { manifest = JSON.parse(readFileSync(path.join(root, "manifest.json"), "utf8")); ok("manifest.json parses", true); }
catch (e) { ok("manifest.json parses", false, e.message); }
if (manifest) {
  ok("manifest version format", /^\d+\.\d+\.\d+$/.test(manifest.version || ""), manifest.version);
  const refs = new Set([
    manifest.background?.service_worker,
    manifest.action?.default_popup,
    ...Object.values(manifest.icons || {}),
    ...(manifest.content_scripts?.flatMap(c => c.js) || []),
  ]);
  for (const r of refs) if (r) ok(`referenced file exists: ${r}`, existsSync(path.join(root, r)));
  // Declared icon sizes match actual PNG IHDR dimensions
  for (const [size, rel] of Object.entries(manifest.icons || {})) {
    const p = path.join(root, rel);
    if (!existsSync(p)) continue;
    const buf = readFileSync(p);
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    ok(`icon ${rel} is ${size}x${size}`, w === +size && h === +size, `actual ${w}x${h}`);
  }
  // package.json / README release name stay in sync with manifest version
  try {
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
    ok("package.json version matches manifest", pkg.version === manifest.version, `${pkg.version} vs ${manifest.version}`);
  } catch { /* package.json optional */ }
  try {
    const readme = readFileSync(path.join(root, "README.md"), "utf8");
    ok("README release zip name matches version", readme.includes(`vespera-v${manifest.version}-chrome-mv3.zip`));
  } catch { /* ignore */ }
}

// JS syntax (parse only, no execution)
for (const f of ["background.js", "content.js", "engine.js", "popup.js"]) {
  try { new vm.Script(readFileSync(path.join(root, f), "utf8"), { filename: f }); ok(`syntax: ${f}`, true); }
  catch (e) { ok(`syntax: ${f}`, false, e.message.split("\n")[0]); }
}

// Local refs from popup.html exist
try {
  const html = readFileSync(path.join(root, "popup.html"), "utf8");
  for (const m of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
    const r = m[1];
    if (/^(https?:|data:|\/\/)/.test(r)) continue;
    ok(`popup.html ref exists: ${r}`, existsSync(path.join(root, r)));
  }
} catch (e) { ok("popup.html readable", false, e.message); }

// Secret scan over tracked files
const secretRe = /(ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY|api[_-]?key\s*[:=]\s*['"][^'"]{8,}|password\s*[:=]\s*['"][^'"]+)/i;
let tracked = [];
try { tracked = execSync("git ls-files", { cwd: root, encoding: "utf8" }).split(/\r?\n/).filter(Boolean); } catch { tracked = []; }
let hits = 0;
for (const rel of tracked) {
  const p = path.join(root, rel);
  if (!existsSync(p)) continue;
  if (secretRe.test(readFileSync(p, "utf8"))) { hits++; console.log(`FAIL secret-like string in ${rel}`); }
}
ok("secret scan (tracked files)", hits === 0, `${tracked.length} files scanned, ${hits} hits`);

console.log(`check: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
