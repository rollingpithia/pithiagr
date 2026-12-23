<script>
  import { onMount } from 'svelte';
  import { base } from '$app/paths';
  import { HERO_RENDER } from '$lib/hero-objects.js';

  let container;

  /** Calls back once the page itself has loaded and the browser has a free moment. */
  function whenIdle(callback) {
    const soon = () =>
      window.requestIdleCallback ? requestIdleCallback(callback, { timeout: 2000 }) : setTimeout(callback, 200);
    if (document.readyState === 'complete') soon();
    else window.addEventListener('load', soon, { once: true });
  }

  onMount(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const wide = window.matchMedia('(min-width: 768px)');
    /** @type {AbortController | undefined} */
    let running;

    function sync() {
      const wanted = !reduce.matches && (HERO_RENDER.phones || wide.matches);
      if (wanted === Boolean(running)) return;
      if (!wanted) {
        running.abort();
        running = undefined;
        return;
      }

      const { signal } = (running = new AbortController());
      whenIdle(async () => {
        if (signal.aborted) return;
        try {
          // Loaded on demand, so three.js never holds up the page itself.
          const { initThreeHero } = await import('$lib/three-hero.js');
          if (!signal.aborted) await initThreeHero(container, { base, signal });
        } catch (err) {
          // No WebGL on this device: the page is complete without the papers.
          if (import.meta.env.DEV) console.warn('[hero] not started', err);
        }
      });
    }

    sync();
    reduce.addEventListener('change', sync);
    wide.addEventListener('change', sync);

    return () => {
      reduce.removeEventListener('change', sync);
      wide.removeEventListener('change', sync);
      running?.abort();
    };
  });
</script>

<div id="webgl-container" bind:this={container} aria-hidden="true"></div>
