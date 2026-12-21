import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";

const ROOT = process.cwd();
const SOURCE_ROOT = path.resolve(ROOT, "new-avatars");
const PUBLIC_ROOT = path.resolve(ROOT, "frontend", "public", "avatars");
const FOLDERS = ["new", "locked"];
const SIZES = [256, 512];
const HEAD_TOP = 0.08;
const SUBJECT_WIDTH_RATIO = 0.9;

function isImage(name) {
  return /\.(png|jpe?g|webp|gif|avif)$/i.test(name);
}

async function readManifest(folder) {
  const p = path.join(SOURCE_ROOT, folder, "manifest.json");
  return JSON.parse(await fs.readFile(p, "utf8"));
}

async function backdropAndSubject(sourcePath) {
  const img = sharp(sourcePath);
  const meta = await img.metadata();
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height;
  const hasAlpha = !!meta.hasAlpha;
  // sample corners for opaque backdrop
  function sample(x0, y0) {
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let y = y0; y < y0 + 8 && y < h; y++)
      for (let x = x0; x < x0 + 8 && x < w; x++) {
        const i = (y * w + x) * 4;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; a += data[i + 3]; n++;
      }
    return { r: r / n, g: g / n, b: b / n, a: a / n };
  }
  let bg;
  if (hasAlpha) {
    // subject average
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 10) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
    }
    const ar = n ? r / n : 128, ag = n ? g / n : 128, ab = n ? b / n : 128;
    // mix 14% into #101410 (16,20,16)
    bg = {
      r: Math.round(16 * 0.86 + ar * 0.14),
      g: Math.round(20 * 0.86 + ag * 0.14),
      b: Math.round(16 * 0.86 + ab * 0.14),
    };
  } else {
    const c = sample(0, 0);
    bg = { r: Math.round(c.r), g: Math.round(c.g), b: Math.round(c.b) };
  }
  // subject bbox
  const corner = sample(0, 0);
  const bgRef = hasAlpha ? { r: 0, g: 0, b: 0 } : corner;
  let minX = w, minY = h, maxX = 0, maxY = 0, subject = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = data[i + 3];
      let diff;
      if (hasAlpha) diff = a;
      else diff = Math.abs(data[i] - bgRef.r) + Math.abs(data[i + 1] - bgRef.g) + Math.abs(data[i + 2] - bgRef.b);
      const threshold = hasAlpha ? 10 : 24;
      if (diff > threshold) {
        subject++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (subject === 0) {
    minX = 0; minY = 0; maxX = w - 1; maxY = h - 1;
  }
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  return { w, h, hasAlpha, bg, bbox: { minX, minY, maxX, maxY, bw, bh } };
}

async function normalizeOne(sourcePath, outBase) {
  const info = await backdropAndSubject(sourcePath);
  const { bg, bbox } = info;
  const bw = bbox.bw;
  const L = Math.round(bw / SUBJECT_WIDTH_RATIO);
  const side = L;
  // build backdrop-colored square canvas side `side`
  const bgHex = `rgb(${bg.r},${bg.g},${bg.b})`;
  // trim subject
  const offsetY = Math.round(HEAD_TOP * side);
  const availableH = side - offsetY;
  const trimH = Math.min(bbox.bh, availableH);
  const trimmed = await sharp(sourcePath)
    .extract({ left: bbox.minX, top: bbox.minY, width: bw, height: trimH })
    .toBuffer();
  // create canvas
  const offsetX = Math.round((side - bw) / 2);
  const canvas = sharp({
    create: { width: side, height: side, channels: 3, background: bg },
  });
  const composited = await canvas
    .composite([{ input: trimmed, left: offsetX, top: offsetY }])
    .png()
    .toBuffer();
  // resize to 512 master
  const master = await sharp(composited).resize(512, 512, { fit: "fill" }).toBuffer();
  // write sizes
  for (const size of SIZES) {
    const dir = path.join(PUBLIC_ROOT, outBase.split("/")[0], String(size));
    // outBase like new/01_... ; folder = first segment
    await fs.mkdir(dir, { recursive: true });
    const filename = outBase.split("/").slice(1).join("/") + ".webp";
    // Actually outBase should be id without ext; filename uses basename
    const baseName = path.basename(outBase);
    const outPath = path.join(PUBLIC_ROOT, outBase.split("/")[0], String(size), baseName + ".webp");
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await sharp(master).resize(size, size, { fit: "fill" }).webp({ quality: 90 }).toFile(outPath);
  }
  // verify
  const verifyPath = path.join(PUBLIC_ROOT, outBase.split("/")[0], "512", path.basename(outBase) + ".webp");
  const vMeta = await sharp(verifyPath).metadata();
  if (vMeta.width !== 512 || vMeta.height !== 512) throw new Error(`not square: ${verifyPath}`);
  if (vMeta.hasAlpha) throw new Error(`has alpha: ${verifyPath}`);
  // check head top
  const { data: vData, info: vInfo } = await sharp(verifyPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const vw = vInfo.width, vh = vInfo.height;
  // subject bbox in output
  let vMinY = vh, vMaxY = 0, vMinX = vw, vMaxX = 0, vSubject = 0;
  for (let y = 0; y < vh; y++)
    for (let x = 0; x < vw; x++) {
      const i = (y * vw + x) * 4;
      const r = vData[i], g = vData[i + 1], b = vData[i + 2];
      const dist = Math.abs(r - bg.r) + Math.abs(g - bg.g) + Math.abs(b - bg.b);
      if (dist > 24) {
        vSubject++;
        if (y < vMinY) vMinY = y;
        if (y > vMaxY) vMaxY = y;
        if (x < vMinX) vMinX = x;
        if (x > vMaxX) vMaxX = x;
      }
    }
  const topPct = vMinY / vh;
  if (topPct < 0.04 || topPct > 0.14) throw new Error(`head top ${topPct} out of range: ${verifyPath}`);
  const leftMargin = vMinX / vw;
  const rightMargin = (vw - 1 - vMaxX) / vw;
  if (leftMargin > 0.12 || rightMargin > 0.12) throw new Error(`dark margin band: ${verifyPath}`);
  // alpha check
  for (let i = 3; i < vData.length; i += 4) {
    if (vData[i] < 255) throw new Error(`not opaque: ${verifyPath}`);
  }
  // variance check (blank/flat output)
  let vr = 0, vg = 0, vb = 0, vn = 0;
  for (let i = 0; i < vData.length; i += 4) { vr += vData[i]; vg += vData[i+1]; vb += vData[i+2]; vn++; }
  const vmean = (vr/vn + vg/vn + vb/vn) / 3;
  let vsq = 0;
  for (let i = 0; i < vData.length; i += 4) { const v = (vData[i]+vData[i+1]+vData[i+2])/3; vsq += (v-vmean)*(v-vmean); }
  const vstd = Math.sqrt(vsq/vn);
  if (vstd < 8) throw new Error(`near-zero variance (blank): ${verifyPath}`);
  return { bg, topPct };
}

async function main() {
  const contactImages = [];
  for (const folder of FOLDERS) {
    const manifest = await readManifest(folder);
    for (const entry of manifest) {
      const sourcePath = path.join(SOURCE_ROOT, folder, entry.file);
      const id = entry.file.replace(/\.[^.]+$/, "");
      const outBase = `${folder}/${id}`;
      const { bg } = await normalizeOne(sourcePath, outBase);
      entry.bg = `#${bg.r.toString(16).padStart(2, "0")}${bg.g.toString(16).padStart(2, "0")}${bg.b.toString(16).padStart(2, "0")}`;
      contactImages.push({ folder, id, bg: entry.bg });
    }
    await fs.writeFile(path.join(SOURCE_ROOT, folder, "manifest.json"), JSON.stringify(manifest, null, 2));
  }
  // verify catalog/files agreement (no missing or orphaned normalized files)
  for (const folder of FOLDERS) {
    const manifest = await readManifest(folder);
    if (manifest.length === 0) continue;
    const expected = new Set(manifest.map((e) => e.file.replace(/\.[^.]+$/, "")));
    // catalog image path must exist on disk in public folder
    for (const entry of manifest) {
      const catalogPath = path.join(PUBLIC_ROOT, folder, entry.file);
      try { await fs.access(catalogPath); } catch { throw new Error(`catalog image path missing on disk: ${folder}/${entry.file}`); }
    }
    for (const size of SIZES) {
      const dir = path.join(PUBLIC_ROOT, folder, String(size));
      let files = [];
      try { files = await fs.readdir(dir); } catch { throw new Error(`missing dir: ${dir}`); }
      const onDisk = new Set(files.filter((f) => /\.webp$/i.test(f)).map((f) => f.replace(/\.webp$/i, "")));
      // missing
      for (const id of expected) {
        if (!onDisk.has(id)) throw new Error(`missing normalized file: ${folder}/${size}/${id}.webp`);
      }
      // orphaned
      for (const id of onDisk) {
        if (!expected.has(id)) throw new Error(`orphaned normalized file: ${folder}/${size}/${id}.webp`);
      }
    }
    // variance check on each 512 output already done in normalizeOne
  }
  console.log("Normalized avatar verification passed.");

  // contact sheet
  const cols = 8;
  const size40 = 40, size160 = 160;
  const rows = Math.ceil(contactImages.length / cols);
  const sheetW = cols * (size160 + 16);
  const sheetH = rows * (size160 + size40 + 24) + 24;
  const composites = [];
  let idx = 0;
  for (const img of contactImages) {
    const x = (idx % cols) * (size160 + 16);
    const y = Math.floor(idx / cols) * (size160 + size40 + 24);
    const p40 = path.join(PUBLIC_ROOT, img.folder, "256", img.id + ".webp");
    const p160 = path.join(PUBLIC_ROOT, img.folder, "512", img.id + ".webp");
    // resize to circle? just place square; CSS circle later. We'll mask circle via sharp.
    const c40 = await sharp(p40).resize(size40, size40).toBuffer();
    const c160 = await sharp(p160).resize(size160, size160).toBuffer();
    composites.push({ input: c160, left: x, top: y });
    composites.push({ input: c40, left: x + (size160 - size40) / 2, top: y + size160 + 8 });
    idx++;
  }
  const sheet = sharp({ create: { width: sheetW, height: sheetH, channels: 3, background: { r: 11, g: 13, b: 11 } } }).composite(composites);
  const sheetPath = "/tmp/avatar-contact-sheet.png";
  await sheet.png().toFile(sheetPath);
  console.log(`Normalized ${contactImages.length} avatars. Contact sheet: ${sheetPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });