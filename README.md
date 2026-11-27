# quaverstudio.github.io

Official static website for **Quaver** and **Quaver Studio** (`v2.0`), deployed via GitHub Pages at <https://quaverstudio.github.io/>.

## Structure

- `index.html` — Product landing page featuring an interactive Pocket Practice Console (with live Web Audio pitch/tempo audition), v2.0 feature highlights, responsive Basic vs. Studio comparison table, multiplatform architecture summary, and roadmap.
- `privacy-policy.html` — Local-first privacy policy for Quaver (`org.taosha.quaver`) and Quaver Studio (`org.taosha.quaver.studio`), served at both `/privacy-policy.html` and `/privacy-policy` on GitHub Pages.
- `styles.css` — Zero-dependency Material 3 Expressive stylesheet using `@layer`, `@scope`, `light-dark()` with `prefers-color-scheme` and `forced-colors` fallbacks, container queries, and OS `text-scale` support.
- `app.js` — Progressive-enhancement module for measurement-driven Popover navigation and the interactive practice console.
- `quaver.svg` / `quaver-studio.svg` — Vector brand marks for Basic and Studio editions.
- `.nojekyll` — Serves static assets directly on GitHub Pages with zero Jekyll build overhead.

## Local Preview

```sh
python3 -m http.server 8000 --directory .
```

Then open <http://localhost:8000/>.
