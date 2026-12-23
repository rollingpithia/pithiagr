import { readdirSync } from 'node:fs';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

const base = process.env.BASE_PATH ?? '';

/** Hero models by number (01.glb, 02.glb …). A .glb wins over an .obj with the same number. */
const heroObjectFiles = [
  ...new Map(
    readdirSync(new URL('./static/assets/hero-objects', import.meta.url))
      .filter((file) => /^\d+\.(glb|obj)$/i.test(file))
      .sort()
      .reverse()
      .map((file) => [parseInt(file, 10), file]),
  ).values(),
].sort();

export default defineConfig({
  plugins: [sveltekit()],
  base,
  define: {
    __HERO_OBJECT_FILES__: JSON.stringify(heroObjectFiles),
  },
});
