# 3D Blockchain Presentation

An immersive, 11-slide, 3D presentation: **How a Blockchain Transaction Is Verified and Added to the Chain** (4 speakers, about 9 to 10 minutes). Built with plain HTML, CSS and JavaScript plus Three.js (r128). All 3D objects are generated in code, so there are no image or model files to download.

## Run it

**Easiest:** double-click `index.html` (Chrome, Edge, Firefox, Safari). You need an internet connection the first time, for Three.js (CDN) and Google Fonts.

**Local server (recommended for the presentation day):**

```bash
cd blockchain-3d-presentation
python3 -m http.server 8000
# open http://localhost:8000
```

**Fully offline:** download `https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js` once and save it as `js/vendor/three.min.js`. The page loads it automatically when the CDNs are not reachable. (Fonts fall back to system fonts offline.)

## Controls

| Action | Keys / buttons |
|---|---|
| Next slide | Right arrow, Down arrow, Page Down, Space, or the Next button |
| Previous slide | Left arrow, Up arrow, Page Up, or the Previous button |
| First / last slide | Home / End |
| Fullscreen | F or the fullscreen button |
| Overview of all slides | O or the grid button (Esc closes it) |
| Restart | Restart button |
| Edit speaker names | Click a name on slide 1 (saved in this browser) |
| Touch screens | Swipe left or right |

The navigation bar fades after 3.5 seconds without movement so the audience watches the slides. Move the mouse to bring it back. The URL hash (`#5`) opens a specific slide.

## Before you present

1. Open the page, click the four `[NAME]` fields on slide 1 and type the student names.
2. Press F for fullscreen and go through all 11 slides once.
3. Read `speaker-notes.md` (script for each speaker) and check `references.md`.

## Files

```
blockchain-3d-presentation/
├── index.html          slides, HUD, loader
├── speaker-notes.md    full speaking script (4 speakers)
├── references.md       sources
├── css/
│   ├── style.css       design system, layout, glass UI
│   ├── animations.css  keyframes, loader, transition FX, finale
│   └── responsive.css  tablets, phones, portrait
├── js/
│   ├── main.js         boot, loader, render loop, error fallbacks
│   ├── navigation.js   slide state, keyboard, fullscreen, overview, names
│   ├── animations.js   text reveals, pointer parallax, transition flash
│   └── scenes3d.js     the 11 Three.js scenes + camera flights
└── assets/             images/ and models/ (empty: everything is procedural)
```

## How the 3D works

One WebGL canvas stays behind the slides. Each slide has its own 3D scene placed far apart on the X axis; changing slide flies the camera there (arc, field-of-view kick and roll). Only the current scene is rendered and animated. Mouse movement adds camera parallax and a small tilt on the glass panels.

| Slide | 3D scene |
|---|---|
| 1 | Luminous hub, orbiting block ring, floating network |
| 2 | Rotating chain of blocks with communicating nodes |
| 3 | Alice, a transaction card and Bob; a token travels across the network |
| 4 | Lock, private key, drawn signature, broadcast wave through nodes |
| 5 | Scanning gate; a valid transaction passes, an invalid one falls |
| 6 | Transaction cards fly into a transparent block; example header fields appear |
| 7 | Split screen: Proof of Work mining rigs vs Proof of Stake validators |
| 8 | Block travels through broadcast, rules check, consensus, accepted (or rejected, alternating) |
| 9 | New block locks onto the chain; the previous hash is copied into it |
| 10 | Camera flies along a long chain inside a large network |
| 11 | Final glowing network, closing pulses, thank-you animation |

## Troubleshooting

- **Plain background, message at top:** Three.js or WebGL is not available. The slides still work. Check the internet connection or use the offline setup above.
- **Slow animation:** close other tabs, use a browser with hardware acceleration enabled. The page lowers its resolution automatically when frames are slow.
- **Fullscreen does nothing:** some embedded browsers block it. Use a normal browser window.

## Customising

Colours are CSS variables at the top of `css/style.css` and the `C` object at the top of `js/scenes3d.js`. Slide text is in `index.html`.
