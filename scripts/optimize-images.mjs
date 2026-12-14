#!/usr/bin/env node
/**
 * Shrinks the app's bundled images to what the UI actually displays.
 *
 * Usage (from the repo root):  node scripts/optimize-images.mjs
 *
 * Needs `sharp` (a root devDependency). Safe to re-run: it only touches files
 * that still need work, so the normal workflow for a new agent is "drop the
 * PNG(s) from valorant-api.com into src/assets/agents (and
 * src/assets/abilities/<Agent>/c|q|e|x.png), run this, commit the .webp".
 * A PNG that hasn't been run through here still works — the globs in
 * src/utils/agentIcon.ts and abilities.ts accept both — it's just heavier.
 *
 * What it does, and why those numbers:
 *
 *  - src/assets/agents/*.png  ->  <Agent>.webp, 128x128, near-lossless
 *    (quality 60). The largest an agent portrait is ever shown is 36 CSS px
 *    (the Agents page cards); 128 px covers that on 3x phone screens with room
 *    to spare. The originals were 512-2048 px and ~25 MB in total. Plain lossy
 *    WebP is avoided on purpose: its 4:2:0 chroma tops out around 30 dB PSNR
 *    on these portraits even at q100, while near-lossless stays above 47 dB
 *    (visually identical) for ~14 KB an icon.
 *
 *  - src/assets/abilities/<Agent>/<slot>.png  ->  <slot>.webp, lossless and at
 *    the source size, capped at 128 px (only Veto's are bigger, at 512).
 *    Ability icons are shown at most 24 CSS px, but these flat glyphs compress
 *    no better when downscaled, so they keep every visible pixel and just
 *    change container.
 *
 *  - src/assets/icons/generator.png and public/favicon.png (the logo; same
 *    file) -> resized in place to 192x192, still PNG. The logo is shown at
 *    most 56 CSS px, and 192 also covers the 180 px apple-touch-icon. It stays
 *    PNG because pages import it by filename and browsers want a PNG favicon.
 *    public/og-image.png is left alone: only link-preview crawlers fetch it.
 *
 * Maps, minimaps and loading screens are already small WebP/JPEG and are not
 * touched (the heatmap draws minimaps large).
 *
 * The full-size originals are in git history (`git log -- src/assets/agents`)
 * if a bigger rendition is ever needed.
 */
import { readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = (p) => path.relative(root, p);

const AGENT_SIZE = 128;
const ABILITY_MAX = 128;
const LOGO_SIZE = 192;

let before = 0;
let after = 0;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

async function listPngs(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const out = [];
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listPngs(p)));
    else if (/\.png$/i.test(e.name)) out.push(p);
  }
  return out.sort();
}

/** Encode `src` with `pipeline`, write it beside the source as .webp, drop the PNG. */
async function toWebp(src, pipeline) {
  const dest = src.replace(/\.png$/i, '.webp');
  const { size: inBytes } = await stat(src);
  const buf = await pipeline(sharp(src)).toBuffer();
  await writeFile(dest, buf);
  await rm(src);
  before += inBytes;
  after += buf.length;
  console.log(`${rel(src)}  ${kb(inBytes)} -> ${rel(dest)}  ${kb(buf.length)}`);
}

// Agent portraits.
for (const src of await listPngs(path.join(root, 'src/assets/agents'))) {
  await toWebp(src, (img) =>
    img
      .resize(AGENT_SIZE, AGENT_SIZE, { fit: 'cover', kernel: 'lanczos3' })
      .webp({ nearLossless: true, quality: 60, effort: 6 })
  );
}

// Ability icons.
for (const src of await listPngs(path.join(root, 'src/assets/abilities'))) {
  await toWebp(src, (img) =>
    img
      .resize(ABILITY_MAX, ABILITY_MAX, { fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' })
      .webp({ lossless: true, effort: 6 })
  );
}

// The logo, kept as PNG.
for (const src of [
  path.join(root, 'src/assets/icons/generator.png'),
  path.join(root, 'public/favicon.png'),
]) {
  const meta = await sharp(src).metadata();
  if ((meta.width ?? 0) <= LOGO_SIZE) continue;
  const { size: inBytes } = await stat(src);
  const buf = await sharp(src)
    .resize(LOGO_SIZE, LOGO_SIZE, { fit: 'contain', kernel: 'lanczos3', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
  await writeFile(src, buf);
  before += inBytes;
  after += buf.length;
  console.log(`${rel(src)}  ${kb(inBytes)} -> ${kb(buf.length)} (${meta.width}px -> ${LOGO_SIZE}px)`);
}

if (before === 0) console.log('Nothing to do: every image is already optimized.');
else console.log(`\nTotal: ${kb(before)} -> ${kb(after)}`);
