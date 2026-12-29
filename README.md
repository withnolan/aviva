# AVIVA

**AVIVA A4. Now with AI.** A parody "AI product launch" website for one plain white sheet of A4 paper, 80 g/m².

**Live site:** https://withnolan.github.io/aviva/ (best on a desktop computer)

AVIVA treats a sheet of paper the way tech companies treat a new AI model: a cinematic launch page, a "multimodal foundation model at 80 g/m²", a context window of 210 × 297 mm, Pro and Pro Max tiers (80 and 500 sheets), a leaderboard, a research paper and a BibTeX entry. The jokes are absurd; the facts about paper are real and sourced.

It is a sibling of [ORYZO](https://oryzo.ai), the parody launch site that [Lusion](https://lusion.co) made for a cork coaster. AVIVA uses the same kind of technique and format (scroll-driven 3D storytelling, deadpan premium copy) but its own concept, look, jokes, code and assets.

> **AVIVA is a fictional parody project.** It is inspired by ORYZO by Lusion and is not affiliated with, endorsed by or connected to Lusion. Nothing is for sale. The reviewers and authors are fictional characters.

The whole project was planned, written, designed and built by a team of AI agents, directed by one person, as an experiment in what AI can make.

## Status

Finished, and made for a desktop browser. How it was made, step by step, is in [`work/PROGRESS.md`](work/PROGRESS.md) and [`work/decisions.md`](work/decisions.md). Outside reviews by a fresh AI juror scored it 6.5, 7 and then 7.5 out of 10, against 8.8, 9 and 9 for ORYZO; the fixes from the third review were made afterwards and have not been scored.

## What's on the page

One sheet of paper, rendered live in WebGL, scrolled through about 60 screens:

- **Loading:** a ream of paper in window light; the progress is printed on it, and it is turned over sheet by sheet until the last one uncovers the site.
- **Opening:** five folded sheets spell AVIVA in a dark room, and the sun comes in over them. Then the I rises out of the word and opens: it was the product all along.
- **Thickness:** a micrometer on black granite closes on the 0.1 mm edge; your cursor is a lamp over it.
- **Intelligence:** draw on the sheet with a pencil, on a desk at night; "Dark mode" switches to a blacklight, and there is writing on the desk.
- **Outputs:** 4.99 g painted on a sunny wall, then a washing line of finished outputs, from noon to dusk: a plane, a boat, a fan, five paper people and a museum frame.
- **Distillation:** folded in half on a blueprint, then torn into A5 and A6. Below A6, it is confetti.
- **Release notes:** printed on a dot-matrix printer in an office with the blinds down; your cursor becomes a lamp that reveals the watermark.
- **Materials:** a magnifying glass over real paper fibres, and some fine print to find with it.
- **The Bleed:** one drop of ink falls and throws up a crown that stands still in the air when you stop scrolling, so your cursor can walk round it. It soaks away along the fibres, and then the camera dives into the drop.
- **Machine unlearning:** the page that says "It can also forget." goes into a shredder, and comes out as an endless fall of paper strips that your cursor parts.
- **Afterlife, reviews and the arena:** a velvet curtain opens on the recycling generations, then on six reviewers folded from paper, who turn to look at your cursor, and a boxing ring where AVIVA meets AVIVA in front of a hall full of origami cranes.
- **Claims, lineup and paper:** nine staged photographs that develop as they arrive, the AVIVA / Notebook Pro / Ream Pro Max lineup, each on its own colour, with a PRINT button that prints the product (one blank page), and the research paper.
- **Ending:** a wire bin in the last sunlight, in the room of the opening, where the sheet you tore comes down as confetti; then a birch wood at sunrise, where the sheet folds itself into a plane, circles past you and leaves with a flock.

Mouse effects run through the whole page. There is a calmer version for `prefers-reduced-motion` and a static fallback when WebGL is unavailable.

## Tech

- Static site, no build step. Everything the site needs is in [`docs/`](docs/), published by GitHub Pages.
- [three.js](https://threejs.org) 0.186.1, [GSAP](https://gsap.com) 3.15.0 with ScrollTrigger, [Lenis](https://lenis.darkroom.engineering) 1.3.26, self-hosted in `docs/vendor/` (with their licence files) and loaded through an import map.
- The paper is a custom shader material with GPU folds, bends, tears, a baked crumple, a pencil paint layer and back-light translucency (`docs/js/paper/`).
- The rooms, the wall, the wood and the claim pictures are rendered with real light in [Blender](https://www.blender.org) Cycles by the scripts in `work/render/`, then projected back into the live scene, so the sheet can move, cast shadows and be drawn on inside a photograph (`docs/js/photo.js`).
- Fonts: Hanken Grotesk, DM Mono and EMS Felix (the pencil's handwriting), self-hosted in `docs/assets/fonts/` (SIL Open Font License); STIX Two is used in the research paper PDF.

## Folders

```
docs/         the website (index.html, css/, js/, assets/, vendor/, research/, lab/)
docs/js/paper/  the 3D paper module
docs/lab/     look-development sandbox pages
docs/research/  the parody research paper (PDF, BibTeX, .obj)
tools/        headless screenshot and frame-rate checker
work/         plans, the creative brief, decisions, reviews and helper scripts
```

## Run it locally

```bash
npm install          # tooling only (Playwright, and the libraries copied into docs/vendor)
npm run serve        # serves docs/ at http://localhost:8080
node tools/shoot.mjs --url http://localhost:8080 --out work/screenshots/check --label aviva
node work/scripts/lead/linkcheck.mjs     # every link and file the site points at
```

Add `?perf` to the address to run a one-minute speed test of your own computer.

## Credits and licence

- Made by [withnolan](https://github.com/withnolan).
- Inspired by ORYZO by Lusion. Not affiliated with Lusion.
- Libraries, fonts and sources: [`docs/CREDITS.md`](docs/CREDITS.md).
- Our code is under the [MIT licence](LICENSE). Words, illustrations and pictures are © 2026 withnolan. Libraries and fonts keep their own licences.
