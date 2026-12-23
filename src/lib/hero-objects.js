/* global __HERO_OBJECT_FILES__ */

/** Fewest papers in the ring. Fewer models than this get repeated to fill it. */
export const HERO_RING_MIN = 8;

/** Static folder — drop models here, numbered 01.glb, 02.glb, 03.glb … */
export const HERO_OBJECTS_DIR = '/assets/hero-objects';

/**
 * Artistic tilt only (degrees), applied AFTER the artwork has been squared up.
 * 0/0/0 faces the camera dead-on.
 */
export const HERO_OBJECT_ROTATION = {
  x: 0,
  y: 0,
  z: 0,
};

/** width is the artwork's width after alignment, so every paper matches. */
export const HERO_OBJECT_SIZE_CM = {
  width: 8,
  height: 2,
};

/**
 * The ring. Papers sit evenly spaced with a gentle in/out and up/down drift.
 *
 *   density   objects in the ring (rounded up to a whole number of passes
 *             through the model list)
 *   radius    orbit distance
 *   variance  small in/out drift
 *   heightY   up/down drift
 *   speed     radians per second
 *   fade      how long the papers stay while the page scrolls away: 1 fades
 *             evenly, higher keeps them longer
 */
export const HERO_ORBIT = {
  radius: 32,
  density: 17,
  variance: 5,
  heightY: 4,
  speed: 0.018,
  fade: 3,
  /** Widen the ring rather than let papers overlap at high counts. */
  autoWiden: true,
};

/**
 * On narrow screens the header is one column: Pythia on top, the text below.
 * There the ring moves up behind her and gets a little smaller, so it doesn't
 * run across the text.
 *
 *   maxWidth  same breakpoint as the single-column header in app.css
 *   lift      how far up, as a share of the screen height
 *   zoom      1 is the desktop size
 *   fade      as above; sooner here, because the text scrolls over the ring
 */
export const HERO_ORBIT_STACKED = {
  maxWidth: 980,
  lift: 0.24,
  zoom: 0.74,
  fade: 1,
};

/**
 * How the layer is drawn. It is always out of focus, so it is drawn small,
 * softened on the GPU and enlarged by the browser. That is what keeps it cheap:
 * at scale 0.5 a Retina screen gets the same picture from 1/16 of the pixels.
 *
 *   phones        false hides the orbit below 768px
 *   blur          softness in CSS pixels
 *   textureWidth  wider artwork is scaled down before it reaches the GPU
 *   levels        a device that can't keep up moves down this list. After the
 *                 last one the papers stay in place as a still picture.
 *                 scale: canvas pixels per CSS pixel · samples: edge smoothing
 *                 · fps: while the ring only drifts (scrolling is never capped)
 */
export const HERO_RENDER = {
  phones: true,
  blur: 3,
  textureWidth: 512,
  levels: [
    { scale: 0.5, samples: 4, fps: 30 },
    { scale: 0.34, samples: 0, fps: 24 },
  ],
};

/**
 * Per-file orientation overrides, keyed by filename.
 *
 *   flipOutward   the wrong face of the booklet is pointing at the camera
 *   reflectPanel  the print is on the inner skin of the cover panel
 *   mirrorTexture the artwork reads backwards
 *   roll          0 | 90 | 180 | 270, spins the artwork in its own plane
 */
export const HERO_OBJECT_FIXES = {};

export const FLAGS = {
  autoAlignArtwork: true,
  dedupeCopies: true,
  lineUp: false,
};

/**
 * Every model in the folder, listed at build time by vite.config.js, so the
 * page never has to ask the server which numbers exist.
 *
 * @param {string} base
 */
export function heroObjectUrls(base) {
  return __HERO_OBJECT_FILES__.map((file) => `${base}${HERO_OBJECTS_DIR}/${file}`);
}
