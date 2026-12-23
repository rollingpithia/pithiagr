<script>
  import { onMount } from 'svelte';
  import { asset } from '$lib/asset.js';

  /**
   * Slow drifting smoke. The puffs are two small pre-drawn images that the
   * graphics card only has to move, so they cost nothing while you read.
   */
  let { count = 7, opacity = 0.5 } = $props();

  /** The artwork is a little under a third of the image, the rest is soft edge. */
  const IMAGE_PER_RADIUS = 2.95;

  /** @type {{ x: number, y: number, size: number, turn: number, dur: number, dly: number, op: number, src: string }[]} */
  let puffs = $state([]);
  let onScreen = $state(false);
  let field;

  onMount(() => {
    puffs = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * 100,
      y: 20 + Math.random() * 70,
      size: (120 + Math.random() * 280) * IMAGE_PER_RADIUS,
      turn: Math.random() * 360,
      dur: 14 + Math.random() * 18,
      dly: -Math.random() * 20,
      op: opacity * (0.4 + Math.random() * 0.7),
      src: asset(`/assets/smoke/${(i % 2) + 1}.webp`),
    }));

    const watch = new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting));
    watch.observe(field);
    return () => watch.disconnect();
  });
</script>

<div class="smokefield" class:smokefield--resting={!onScreen} aria-hidden="true" bind:this={field}>
  {#each puffs as p, i (i)}
    <img
      src={p.src}
      alt=""
      width="256"
      height="256"
      decoding="async"
      style:left="{p.x}%"
      style:top="{p.y}%"
      style:width="{p.size}px"
      style:height="{p.size}px"
      style:margin="{-p.size / 2}px 0 0 {-p.size / 2}px"
      style:opacity={p.op}
      style:--turn="{p.turn}deg"
      style:animation-duration="{p.dur}s"
      style:animation-delay="{p.dly}s"
    />
  {/each}
</div>

<style>
  .smokefield {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }

  img {
    position: absolute;
    max-width: none;
    transform: rotate(var(--turn));
    animation: smoke-drift ease-in-out infinite;
    will-change: transform;
  }

  .smokefield--resting img {
    animation-play-state: paused;
    will-change: auto;
  }

  @keyframes smoke-drift {
    0%,
    100% {
      transform: translate3d(0, 0, 0) rotate(var(--turn)) scale(1);
    }
    50% {
      transform: translate3d(40px, -10px, 0) rotate(calc(var(--turn) + 14deg)) scale(1.06);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    img {
      animation: none;
    }
  }
</style>
