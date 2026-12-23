# Hero floating objects

These 3D models appear in the blurred orbital layer behind the hero header.

## How to add your models

1. Export each product as **GLB** (textures embedded) or **OBJ** (+ `.mtl` + images).
2. Name them `01.glb`, `02.glb`, `03.glb` … and drop them in this folder.

The build lists every numbered file in this folder and the header uses them all. A missing number is skipped. While `npm run dev` is running, restart it after adding a file.

## Ring

Edit `src/lib/hero-objects.js`:

- `HERO_ORBIT.density` — how many papers sit in the ring (currently **17**, rounded up so every model appears equally often)
- `HERO_ORBIT.radius` — orbit distance (currently **32**)
- `HERO_ORBIT_STACKED` — where the ring sits on phones and tablets, behind the silhouette
- `HERO_OBJECT_SIZE_CM.width` — paper width in the scene
- `HERO_OBJECT_ROTATION` — extra tilt after auto-align (`0, 0, 0` faces the camera)
- `HERO_OBJECT_FIXES` — per-file orientation overrides if auto-align guesses wrong

## Speed

Edit `HERO_RENDER` in the same file:

- `phones` — `false` hides the layer below 768px
- `blur` — softness in pixels (currently **3**)
- `levels` — how sharp and how often the layer is drawn. A device that can't keep up moves down the list, and ends with a still picture.

Only the papers in front of the camera are drawn, and nothing runs once the header has scrolled away.

## Tips

- Every visitor downloads these files, so keep each one small: under ~50 KB is easy with a **512px** wide texture. The papers are always blurred, more detail can't be seen.
- Artwork is auto-aligned from the printed cover. If one pack is backwards, add a fix in `HERO_OBJECT_FIXES`.
