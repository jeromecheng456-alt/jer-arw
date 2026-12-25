# jer.arw — photography

Live: https://jer-arw.vercel.app/

Travel photography site. Vite + TypeScript + Three.js + GSAP. No other runtime dependencies.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # → dist/
```

## Pages

- **Loader**: wordmark + counter, then "Enter with sound / Enter in silence" (the click unlocks audio).
- **Home**: Three.js vertical wheel of event covers (after eugenetkv.com). Scroll down / drag up / ↓ = next event (the card below rises to the front). Corner brackets frame the front card. Click it to enter.
  With only one event in `src/data.ts`, home is that one cover photo, held still; click it to enter.
- **Event** (`#/travel`): endless wall of equal portrait tiles with thin borders (after Cristina Gottardi's *Paparazza*).
  Drag, scroll or use the arrow keys to move; it wraps forever. Hovering a photo grows a frame round it that covers its
  8 neighbours, with a caption underneath. The page opens with one photo flicking through the best shots.
  Per event, `wall: 'centre'` in `src/data.ts` brings back the older fixed 3×3 frame in the middle that cycles the best shots.
  The whole previous version (horizontal home ring + centre frame) is tagged `v1-centre-frame`.
  Bottom bar: photo count, the event's local time, link to the next event.
- **Lightbox** on any photo: arrows, swipe, Esc.

## Adding photos

Originals go in `photos/` (git-ignored):

```
photos/travel/cover.jpg             # home ring cover (optional; first "best" otherwise)
photos/travel/best/01.jpg … 10.jpg  # highlights: the opening flick (and the centre frame if wall: 'centre')
photos/travel/all/*.jpg             # the rest of the wall
photos/travel/alt.json              # caption shown on hover and in the viewer: {"01.jpg": "Tokyo, Japan · 2025"}
```

Optional `photos/<event>/order.json`: a list of file names that sets the order on the wall and in the viewer. Without it the wall is shuffled.

**Highest quality always:** use the original exports, never resized, screenshotted or re-saved copies. The viewer file must stay
full resolution and uncompressed further.

Then `npm run photos`. It writes resized WebP files (wall, home) and a full-quality JPEG (photo viewer) to `public/photos/` and `src/photos.json`.
Events without photos keep their generated placeholders. New event: add a row in `src/data.ts`
(slug, title, place, year, optional city + time zone for the clock) and optionally a tune in `STYLES` in `src/audio.ts`.

## Sound (all generated in code, `src/audio.ts`)

- **Music**: live generative jazz with Web Audio: electric-piano comping, walking/bossa bass, brushes or ride,
  vibraphone phrases, reverb and vinyl crackle. One tune per page, switching on the next bar.
  Travel has no entry, so it keeps the home tune; the old destination tunes stay in the code, unused:
  Film Paper (home, F, swing), Kyoto Rain (Japan, D♭ ballad), Han River Nights (Korea, E♭ swing),
  Bossa for Kata (Phuket, G bossa), Summit Air (Rinjani, D modal ballad). Edit tempo/key/chords in `STYLES`.
- **Tick**: home event change, moving across the wall, photo-viewer navigation.
- **Shutter**: `public/sfx/shutter.mp3`, only when a photo opens.

## Tweaks

- Border thickness between photos: `--frame` in `src/style.css` (default 3px).
- Colours: `--bg`, `--ink`, `--accent` in `src/style.css` (light + dark blocks).
- Wall tile size: `cw` in `src/event.ts`. Home wheel card size / spacing: `H`, `GAP`, `VIEW` in `src/ring.ts`.

## Deploy (free)

Push to a GitHub repo, then Settings → Pages → Source: **GitHub Actions** (`.github/workflows/deploy.yml`).
Hash routes + relative base mean it also works as-is on Vercel or Netlify.
