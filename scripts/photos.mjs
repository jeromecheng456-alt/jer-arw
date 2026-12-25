// Turns your originals into web-ready images + src/photos.json.
//
//   photos/<slug>/cover.jpg        → hero ring cover (optional; falls back to first "best")
//   photos/<slug>/best/*.jpg       → the event's rotating ring (8-12 recommended)
//   photos/<slug>/all/*.jpg        → the bordered grid below
//   photos/<slug>/alt.json         → optional {"file.jpg": "description for screen readers"}
//   photos/<slug>/order.json       → optional ["file.jpg", ...]: order on the wall and in the viewer (shuffled without it)
//
// Output: public/photos/<slug>/<group>/<name>-{640,1280}.webp for the wall and home page, plus
// <name>-full.jpg for the photo viewer: the original image data, untouched, with camera metadata removed
// at full resolution (only re-encoded, at quality 100, if it is rotated or not a JPEG). Only redoes changed files.
// Usage: npm run photos
import sharp from 'sharp'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const SRC = path.join(ROOT, 'photos')
const PUB = path.join(ROOT, 'public')
const OUT = path.join(PUB, 'photos')
const SIZES = [640, 1280]
const IMG = /\.(jpe?g|png|webp|tiff?|avif)$/i

if (!existsSync(SRC)) {
  console.log('No photos/ folder yet. Create photos/<slug>/{cover.jpg,best/,all/} and run again.')
  process.exit(0)
}

const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true })
async function images(dir) {
  if (!existsSync(dir)) return []
  return (await readdir(dir)).filter((f) => IMG.test(f)).sort(byName)
}
const clean = (f) => path.parse(f).name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Drop EXIF/XMP (APP1), IPTC (APP13) and comments from a JPEG without touching the image data. */
function stripJpeg(b) {
  const out = [b.subarray(0, 2)]
  let i = 2
  while (i < b.length && b[i] === 0xff && b[i + 1] !== 0xda) {
    const end = i + 2 + b.readUInt16BE(i + 2)
    if (![0xe1, 0xed, 0xfe].includes(b[i + 1])) out.push(b.subarray(i, end))
    i = end
  }
  return Buffer.concat([...out, b.subarray(i)])
}

async function one(file, outBase, alt) {
  const meta = await sharp(file).metadata()
  const turned = (meta.orientation ?? 1) >= 5
  const w = turned ? meta.height : meta.width
  const h = turned ? meta.width : meta.height
  const sizes = [...new Set([...SIZES.filter((s) => s < w), Math.min(w, SIZES.at(-1))])].sort((a, b) => a - b)
  await mkdir(path.dirname(outBase), { recursive: true })
  const srcTime = (await stat(file)).mtimeMs
  for (const s of sizes) {
    const out = `${outBase}-${s}.webp`
    if (existsSync(out) && (await stat(out)).mtimeMs > srcTime) continue
    await sharp(file).rotate().resize({ width: s, withoutEnlargement: true }).webp({ quality: 92, smartSubsample: true }).toFile(out)
  }
  const full = `${outBase}-full.jpg`
  if (!existsSync(full) || (await stat(full)).mtimeMs <= srcTime) {
    const asIs = meta.format === 'jpeg' && (meta.orientation ?? 1) === 1
    await writeFile(
      full,
      asIs
        ? stripJpeg(await readFile(file))
        : await sharp(file)
            .rotate()
            .jpeg({ quality: 100, chromaSubsampling: '4:4:4' })
            .toBuffer(),
    )
  }
  const lq = await sharp(file).rotate().resize({ width: 20 }).webp({ quality: 40 }).toBuffer()
  return {
    file: path.relative(PUB, outBase).split(path.sep).join('/'),
    w,
    h,
    alt,
    sizes,
    lqip: `data:image/webp;base64,${lq.toString('base64')}`,
  }
}

const manifest = {}
const slugs = (await readdir(SRC, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort()
for (const slug of slugs) {
  const dir = path.join(SRC, slug)
  const name = slug[0].toUpperCase() + slug.slice(1)
  let alts = {}
  try {
    alts = JSON.parse(await readFile(path.join(dir, 'alt.json'), 'utf8'))
  } catch {}
  let order = []
  if (existsSync(path.join(dir, 'order.json'))) order = JSON.parse(await readFile(path.join(dir, 'order.json'), 'utf8'))
  const seen = new Set()
  const entry = { best: [], all: [] }
  const coverFile = (await images(dir)).find((f) => /^cover\./i.test(f))
  if (coverFile) entry.cover = await one(path.join(dir, coverFile), path.join(OUT, slug, 'cover'), alts[coverFile] ?? `${name}, cover photo`)
  for (const group of ['best', 'all']) {
    const files = await images(path.join(dir, group))
    for (const [i, f] of files.entries()) {
      const photo = await one(path.join(dir, group, f), path.join(OUT, slug, group, clean(f)), alts[f] ?? `${name}, photo ${i + 1}`)
      if (order.length) {
        if (!order.includes(f)) console.warn(`\n${slug}: ${f} is not in order.json, so it goes last`)
        photo.n = order.includes(f) ? order.indexOf(f) : order.length
        seen.add(f)
      }
      entry[group].push(photo)
      process.stdout.write(`\r${slug}/${group}: ${i + 1}/${files.length}   `)
    }
    if (files.length) process.stdout.write('\n')
  }
  for (const f of order) if (!seen.has(f)) console.warn(`${slug}: order.json lists ${f}, which does not exist`)
  manifest[slug] = entry
}
await writeFile(path.join(ROOT, 'src', 'photos.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(`Wrote src/photos.json for: ${slugs.join(', ') || '(none)'}`)
