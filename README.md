# jer.arw — photography

Travel photography site. Vite + TypeScript + Three.js + GSAP. No other runtime dependencies.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # → dist/
```

## Pages

- **Loader**: wordmark + counter, then "Enter with sound / Enter in silence" (the click unlocks audio).
- **Home**: Three.js ring of event covers. Scroll down / drag left / → = next event (the card on the right). Click the front card to enter.
- **Event** (`#/japan`): endless wall of equal portrait tiles with thin borders (after Cristina Gottardi's *Paparazza*).
  Drag, scroll or use the arrow keys to move; it wraps forever. The 3×3 hole in the middle cycles through the event's best shots.
  Bottom bar: photo count, the event's local time, link to the next event.
- **Lightbox** on any photo: arrows, swipe, Esc.

## Adding photos

Originals go in `photos/` (git-ignored):

```
photos/japan/cover.jpg              # home ring cover
photos/japan/best/01.jpg … 10.jpg   # the highlights cycling in the middle of the wall
photos/japan/all/*.jpg              # the rest of the wall
photos/japan/alt.json               # optional: {"01.jpg": "Fushimi Inari gates at dawn"}
```

Then `npm run photos`. It writes resized WebP files to `public/photos/` and `src/photos.json`.
Events without photos keep their generated placeholders. New event: add a row in `src/data.ts`
(slug, title, place, year, city + time zone) and a tune in `STYLES` in `src/audio.ts`.

## Sound (all generated in code, `src/audio.ts`)

- **Music**: live generative jazz with Web Audio: electric-piano comping, walking/bossa bass, brushes or ride,
  vibraphone phrases, reverb and vinyl crackle. One tune per page, switching on the next bar:
  Film Paper (home, F, swing), Kyoto Rain (Japan, D♭ ballad), Han River Nights (Korea, E♭ swing),
  Bossa for Kata (Phuket, G bossa), Summit Air (Rinjani, D modal ballad). Edit tempo/key/chords in `STYLES`.
- **Tick**: home event change, moving across the wall, photo-viewer navigation.
- **Shutter**: `public/sfx/shutter.mp3`, only when a photo opens.

## Tweaks

- Border thickness between photos: `--frame` in `src/style.css` (default 3px).
- Colours: `--bg`, `--ink`, `--accent` in `src/style.css` (light + dark blocks).
- Wall tile size: `cw` in `src/event.ts`. Home ring card size: `H` / `VIEW` in `src/ring.ts`.

## Deploy (free)

Push to a GitHub repo, then Settings → Pages → Source: **GitHub Actions** (`.github/workflows/deploy.yml`).
Hash routes + relative base mean it also works as-is on Vercel or Netlify.
