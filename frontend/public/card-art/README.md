# Card art assets

Drop a transparent-background image here named `<key>.webp` or `<key>.png` to override the built-in SVG illustration for that key.

Keys: welcome, event, update, announcement, code, alert, hero.

Spec: transparent background, 640x640, WebP or PNG, under 60 KB, subject centred with margin for the glow.

Run `node scripts/card-art-manifest.mjs` (or `pnpm card-art:manifest`) to regenerate manifest.json.
