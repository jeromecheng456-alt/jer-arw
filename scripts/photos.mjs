// Turns your originals into web-ready images + src/photos.json.
//
//   photos/<slug>/cover.jpg        → hero ring cover (optional; falls back to first "best")
//   photos/<slug>/best/*.jpg       → the event's rotating ring (8-12 recommended)
//   photos/<slug>/all/*.jpg        → the bordered grid below
//   photos/<slug>/alt.json         → optional {"file.jpg": "description for screen readers"}
//
// Output: public/photos/<slug>/<group>/<name>-{640,1280,2048}.webp (only re-encodes changed files).
// Usage: npm run photos
import sharp from 'sharp'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const SRC = path.join(ROOT, 'photos')
const PUB = path.join(ROOT, 'public')
const OUT = path.join(PUB, 'photos')
const SIZES = [640, 1280, 2048]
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
    await sharp(file).rotate().resize({ width: s, withoutEnlargement: true }).webp({ quality: 80 }).toFile(out)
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
  const entry = { best: [], all: [] }
  const coverFile = (await images(dir)).find((f) => /^cover\./i.test(f))
  if (coverFile) entry.cover = await one(path.join(dir, coverFile), path.join(OUT, slug, 'cover'), alts[coverFile] ?? `${name}, cover photo`)
  for (const group of ['best', 'all']) {
    const files = await images(path.join(dir, group))
    for (const [i, f] of files.entries()) {
      entry[group].push(await one(path.join(dir, group, f), path.join(OUT, slug, group, clean(f)), alts[f] ?? `${name}, photo ${i + 1}`))
      process.stdout.write(`\r${slug}/${group}: ${i + 1}/${files.length}   `)
    }
    if (files.length) process.stdout.write('\n')
  }
  manifest[slug] = entry
}
await writeFile(path.join(ROOT, 'src', 'photos.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(`Wrote src/photos.json for: ${slugs.join(', ') || '(none)'}`)
