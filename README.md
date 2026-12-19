# jer.arw — photography

Travel photography site. Vite + TypeScript + Three.js + GSAP + Lenis.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # → dist/
```

## Pages

- **Home**: Three.js ring of event covers. Scroll down / drag left / → key = next event (the card on the right). Click the front card to enter.
- **Event** (`#/japan`): pinned ring of best shots, turned by scrolling, then a bordered masonry grid of the rest, then a link to the next event.
- Lightbox on any photo: arrows, swipe, Esc.

## Adding photos

Originals go in `photos/` (git-ignored):

```
photos/japan/cover.jpg
photos/japan/best/01.jpg … 10.jpg   # ring, 8-12 is ideal
photos/japan/all/*.jpg             # grid
photos/japan/alt.json              # optional: {"01.jpg": "Fushimi Inari gates at dawn"}
```

Then `npm run photos`. It writes resized WebP files to `public/photos/` and `src/photos.json`.
Events without photos keep their placeholders. New events: add a row in `src/data.ts`
(and optionally `public/audio/<slug>.mp3` + a name in `music.tracks`).

## Tweaks

- Grid border thickness: `--frame` in `src/style.css` (default 3px).
- Colours: `--bg`, `--ink`, `--accent` in `src/style.css` (light + dark blocks).
- Ring card size: `H` and camera distance `VIEW` in `src/ring.ts`.

## Sound

- Shutter: `public/sfx/shutter.mp3` (plays on event change, entering an event, opening a photo).
- Ambient music: `public/audio/<home|slug>.mp3`, crossfades between pages.
  Tracks by Kevin MacLeod (incompetech.com), licensed under Creative Commons: By Attribution 4.0
  (https://creativecommons.org/licenses/by/4.0/). The credit is shown on the home page, event footers and in the header while playing:
  Gymnopédie No. 1 (home), Meditation Impromptu 01 (Japan), Dreamer (Korea), Bathed in the Light (Phuket), Healing (Rinjani, trimmed to 4 min).

## Deploy (free)

Push to a GitHub repo, then Settings → Pages → Source: **GitHub Actions**. The workflow in
`.github/workflows/deploy.yml` builds and publishes on every push to `main`.
Hash routes + relative base mean it also works as-is on Netlify or Vercel.
