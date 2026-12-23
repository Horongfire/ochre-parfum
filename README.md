# OCHRE

A concept perfume house by [Perigee](https://perigee-one.vercel.app). The brand is fictional and nothing is for sale.

Click a bottle in the canyon and the camera walks up to it: each move is a pre-rendered AI clip played as WebP frames on a canvas, then the stone panel slides in.

- Stills: Gemini. Camera moves: Google Flow (Mesa, Arroyo) and Higgsfield MiniMax H3 Max (Sirocco).
- Originals live in `src-assets/` (not deployed, see `.vercelignore`).
- Plain HTML, CSS and JS. No build step.

`dusk.js` plays the end of Mesa's chapter live: the photographed day and night of the same view are mixed in a shader as you scroll, so the sun sinks, the shadow climbs the mesa, the stars come out and the bottle keeps its glow. The fly-in to the bottle is a camera move through the depth of the canyon photograph, not a crossfade.
