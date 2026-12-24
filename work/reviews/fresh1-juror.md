# fresh1: outside juror review of AVIVA (live) vs ORYZO

Live URL https://withnolan.github.io/aviva/, 1440x900 desktop, headless Chromium with software WebGL. 63 scroll frames (one every 900 px, 0 to 55,800 of 56,700), 30 frames re-taken after a longer settle, and 13 interaction frames. ORYZO was judged from 16 frames of the supplied recording, not live.
All AVIVA files below are in `/home/user/aviva/work/screenshots/fresh1/`. The number in the file name is the scroll position in px.

## 1. Scores

| | AVIVA | ORYZO | Why |
|---|---|---|---|
| Visual quality | 6.5 | 9 | Good type and restraint, but many frames are one pale rectangle on a pale ground. ORYZO has photographic richness and colour. |
| 3D craft | 6 | 9 | The Arena, UV desk and ink are real scenes. The hero object, the sheet, often reads as a flat CSS box; props are simple primitives. |
| Humour | 8 | 8 | AVIVA's writing is as good, sometimes sharper. |
| Pacing | 5.5 | 8.5 | Several blank or nearly blank stops, and three scenes that hold for screens without changing. |
| Interaction | 7.5 | 7.5 | More to do than ORYZO, and it pays off in jokes. Two of the tools show too little. |
| **Overall** | **6.5** | **8.8** | An honourable mention today. The gap is image-making and polish, not ideas. |

## 2. The 3 best moments

1. **"Tested against the competition." (The Arena).** Two blank sheets on podiums, an audience of paper cranes, and after the vote: "You preferred AVIVA. So does everyone. Both responses were AVIVA", with a leaderboard tied at 50.0%. Best scene and best joke. `int-arena-vote-38900.jpg`
2. **"Dark mode."** The desk drops to blacklight and the sheet fluoresces. Beautiful, funny and true. `b-09900.jpg`
3. **"Absorption: total."** One ink drop fills the screen and becomes the background of the next chapter. The only real scene-to-scene transition of ORYZO quality. `c-29700.jpg`, `c-30600.jpg`

Close behind: "Selected outputs" copy ("Ignore all previous instructions. / Shown. Complied.").

## 3. The 10 changes, ranked by impact divided by effort

1. **"We weighed the weights."** The giant 4 of "4.99 g" prints over the heading: "weights" reads "weig ts". It holds for over a screen, in the same dark ink. `b-11700.jpg`, `b-12600.jpg`, `int-weights-hover-12300.jpg`. *Fix:* put the heading in the clear area at bottom left, or shrink the number about 20% and lower its top to y=320.
2. **"Rated in corners."** The sheet covers the second line of the subtitle and the 4/4 rating key, which is the setup for the whole section. Just before that it slides behind the headline. `c-34200.jpg`, `settle-34200.jpg`, `settle-33950.jpg`. *Fix:* hold the sheet below y=480 until the heading has scrolled out, or bring it in from below with the cast.
3. **Blank stops between chapters.** Full screens with nothing: `settle-18000.jpg` (before "Halve it"), `settle-31100.jpg` (after the ink). Nearly nothing: `settle-10800.jpg` (a lamp falling off), `settle-26100.jpg` and `settle-46800.jpg` (a sheet, no words), `settle-31500.jpg`. *Fix:* overlap chapters, so the next heading is on screen before the last object leaves. Remove 0.5 to 1 screen from each.
4. **"Intelligence, built in." and two other static holds.** From 5,400 to 9,000 px, about four screens, the picture does not change (`a-05400.jpg` to `b-09000.jpg`). "Tested against the competition." (`c-38700.jpg`, `c-39600.jpg`) and "Sheets used: 1 of 500." (`d-52200.jpg`, `d-53100.jpg`) also repeat. *Fix:* cut the Intelligence hold to about 1.5 screens, or let scroll play a demo: the pencil draws, AVIVA replies, the caption changes. The basket needs one screen.
5. **The sheet itself, first at "Ours stopped there."** The star of the site is a flat off-white rectangle with no visible shadow, curl or grain: `a-01800.jpg`, `settle-01350.jpg`. Its 2D fallback (`fallback503-a-01800.jpg`) has a better shadow. The merge just before it is a pile of overlapping white boxes (`a-00900.jpg`). *Fix:* one hero light set-up: raking key light, soft contact shadow, slight curl, visible edge thickness, background half a stop darker. Reuse it wherever the sheet is alone.
6. **"Selected outputs." lighting.** The same white paper is beige, blue-white, cream, mid-grey and finally almost charcoal along one washing line: `b-14400.jpg` to `b-17100.jpg`, `settle-17600.jpg`. It looks like a lighting bug, and the boat and flat sheets lose their form. *Fix:* fix the exposure for the section and keep paper above about 80% brightness. Let shadows move, not the paper's colour. Enlarge the boat and the plane, which are the pay-offs.
7. **"Context window…" (Claims strip).** The first cards arrive with blank image areas and a blank left third (`settle-40500.jpg`). When filled, about a quarter of every card stays empty between text and footnote (`d-43200.jpg`, `d-44100.jpg`). ORYZO's equivalent strip is full-bleed image with huge type. *Fix:* have pictures revealed before cards enter, run the picture to the full card height with type over it, and give the two best claims ("Zero hallucinations.", "Refusal rate: 0.0 %.") headline-size type.
8. **"No glue. Just attraction." magnifier.** It is an empty rectangle: inside looks exactly like outside, both at rest and dragged. `c-28800.jpg`, `int-magnifier-28900.jpg`. *Fix:* show the crossing-fibre texture that already appears in the ink scene (`c-30600.jpg`) at 6 to 8x inside the frame, with a lens edge.
9. **Small, faint type and the ruler over content.** Many labels look about 10 to 11 px, and the cast's name plates cannot be read (`c-36000.jpg`). The right-hand ruler runs through content: the hero "4" (`a-00000.jpg`), sheets and captions (`b-14400.jpg`, `b-16200.jpg`), the recycling bin (`c-36900.jpg`), claim cards (`d-43200.jpg`). *Fix:* 12 to 13 px minimum, bigger plates, a 110 px right gutter, and fade the ruler numbers when something passes behind.
10. **"Release notes." printer.** A great idea with the plainest model on the site: a flat taupe box, cropped, filling the lower left, with small blurry print and big gaps. `b-23400.jpg`, `c-25200.jpg`. *Fix:* give the case bevels, a seam, a panel, light falloff and a shadow; print the text about 40% larger at higher texture resolution, with lines closer together. More effort than the others, but it is on screen for over three screens.

Not in the ten, but worth doing: the finale. "Release it" clears the screen to a small credit and a GitHub button (`int-release2-54900.jpg`). The closing image should be the best one on the site; let the planes fill the frame.

## 4. Broken

### Real faults (seen again after a settle, or in separate runs)
- Number over heading, "We weighed the weights." `b-11700.jpg`, `b-12600.jpg`
- Sheet over subtitle and rating key, "Rated in corners." `settle-34200.jpg`
- Blue dimension label prints on the rule and beside "1/16 m²", "Halve it. It's still AVIVA." `settle-18400.jpg`, `b-18900.jpg`
- The recycling bin's quote scrolls over the Arena's lamps and board, and loses its first letters. `settle-37800.jpg`
- "Seven folds. No new features." slides across the logo. `c-27900.jpg`. The Dark mode text does the same. `settle-10350.jpg`
- The top navigation has no backing: table rows run under it (`settle-50000.jpg`), printer paper runs under the logo (`b-23400.jpg`).
- "Please turn over" prints over the table's Memory row. `d-49500.jpg`
- Magnifier magnifies nothing visible. `int-magnifier-28900.jpg`
- Last BibTeX line is cut off at the box edge. `d-51300.jpg` (it may scroll sideways; there is no sign that it does).
- Blank screens: `settle-18000.jpg`, `settle-31100.jpg`
- **One failed file removes all the 3D.** On my first visit GitHub Pages returned one 503, for `js/portrait.js`. The site fell back to "3D is unavailable on this device" for the whole visit. The 503 was a passing server error (three later requests returned 200), but the fragility is real. *Fix:* retry once, and load non-essential modules separately so that they can fail alone.
- **The 2D fallback is broken.** Two captions print on top of each other, unreadable, and there are empty dark screens. `fallback503-a-05400.jpg`, `fallback503-a-02700.jpg`, `fallback503-a-04500.jpg`

### Could be capture artefacts (check on a real GPU)
- Stair-stepped edges on sheets, tape, crane rows and the bin's wire (`d-52200.jpg`, `a-05400.jpg`). The canvas was full size (1440x900), so this is missing smoothing. The test renderer, or a low-power quality mode, may be the cause.
- Speckled floor in the micrometer scene (`a-04500.jpg`) and ragged fold lines on the paper plane (`b-14400.jpg`).
- Captions sitting on the sheets as the washing line rises (`settle-13500.jpg`): it persists when stopped there, but is a passing position.
- The sheet sitting above the last headline (`settle-53600.jpg`): also a passing position.
- Micrometer sentences appear only briefly. Four of seven stops there had no words, so I may have missed some.

## 5. Too close to ORYZO?

No copied asset, render or line of copy seen in the 16 frames. Palette, type, ruler, crop marks and jokes are AVIVA's own. The near points:
- **Line-up:** "Notebook Pro / Ream Pro Max" is the same Pro / Pro Max joke as "ORYZO Pro / Pro Max", with the same "more units, stacked" punchline and a three-column table below it. The nearest thing to a copy. The print-dialog framing helps; renaming the tiers would settle it.
- **Persistent bottom-centre cue:** "Please turn over" sits where "Scroll to continue" sits, with the same icon-plus-capitals form. Funnier here, and acceptable.
- **Type a message onto the product:** same mechanic as "Smart Flip Encryption", different joke. Fine.
- **Horizontal claims strip** with wide and narrow cards: same format and position in the story. Making it richer (item 7) will make it look more similar, so keep the crop marks and measurement lines.
- The footer names ORYZO and Lusion as inspiration and says there is no affiliation. Good.

## Not checked
Phones and tablets, real-GPU smoothness and frame rate, sound, keyboard and screen-reader use, reduced motion, the PDF/OBJ/BibTeX files, footer links, whether the paper facts are true, and ORYZO live. Between the 900 px stops I saw only the settle frames. "Point at a fold" was hovered at one point only, with no clear response (`int-fold-hover-27000.jpg`), so I did not call it a fault.
