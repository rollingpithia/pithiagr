<script>
  import { onMount } from 'svelte';
  import { fade } from 'svelte/transition';
  import ColumnSvg from './ColumnSvg.svelte';
  import { asset } from '$lib/asset.js';
  import { LOCALES } from '$lib/i18n/index.js';

  /** @type {{ t: import('$lib/i18n/index.js').Messages, lang: string, setLang: (code: string) => void, onEnter: () => void, onLeave: () => void }} */
  let { t, lang, setLang, onEnter, onLeave } = $props();

  /** @type {HTMLDivElement} */
  let gate;

  // Keyboards and screen readers start here, not in the page behind.
  onMount(() => gate.focus({ preventScroll: true }));
</script>

<div
  bind:this={gate}
  role="dialog"
  aria-modal="true"
  tabindex="-1"
  class="age-gate"
  out:fade|global={{ duration: 600 }}
>
  <div class="age-gate-columns" aria-hidden="true">
    <div class="age-gate-column"><ColumnSvg side="left" height="100%" /></div>
    <div class="age-gate-column"><ColumnSvg side="right" height="100%" /></div>
  </div>

  <div class="age-gate-page">
    <div class="age-gate-lang" role="group" aria-label={t.age.language}>
      {#each LOCALES as locale (locale.code)}
        <button
          type="button"
          lang={locale.htmlLang}
          class:active={lang === locale.code}
          aria-pressed={lang === locale.code}
          onclick={() => setLang(locale.code)}
        >
          {locale.name}
        </button>
      {/each}
    </div>

    <div class="container age-gate-inner">
      <div class="age-gate-logo">
        <img src={asset('/assets/pithia-silhouette.png')} alt="" />
      </div>

      <div class="eyebrow age-gate-eyebrow">{t.age.eyebrow}</div>
      <h1 class="display age-gate-title">{t.age.title}</h1>
      <p class="lead age-gate-sub">{t.age.sub}</p>

      <div class="age-gate-actions">
        <button class="btn" onclick={onEnter}>
          <span>{t.age.enter}</span>
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="1.5" fill="none" />
          </svg>
        </button>
        <button class="btn btn--ghost" onclick={onLeave}>{t.age.leave}</button>
      </div>

      <div class="hairline age-gate-rule"></div>
      <div class="age-gate-legal">{t.age.legal}</div>
    </div>
  </div>
</div>

<style>
  .age-gate {
    position: fixed;
    inset: 0;
    z-index: 1000;
    background: oklch(0.97 0.012 85);
    overflow: hidden auto;
    overscroll-behavior: contain;
    outline: none;
  }

  /* The paper is solid from the first moment, only what is on it fades in. */
  .age-gate > :global(*) {
    animation: fadeIn 0.8s ease both;
  }

  .age-gate-columns {
    position: fixed;
    inset: 0;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    padding: 0 4vw;
    color: oklch(0.85 0.01 80);
    opacity: 0.7;
    pointer-events: none;
  }

  .age-gate-column {
    display: flex;
    width: 9vw;
    height: 62vh;
  }

  /* each column stands against its own side of the screen */
  .age-gate-column:last-child {
    justify-content: flex-end;
  }

  .age-gate-column > :global(svg) {
    flex: none;
  }

  /* Languages on top, where they stay put when the text below changes length.
     The rest is centred under them, and scrolls when the screen is too short. */
  .age-gate-page {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 20px;
    min-height: 100%;
    padding: clamp(16px, 3.4vh, 32px) 0 max(16px, env(safe-area-inset-bottom));
  }

  .age-gate-lang {
    flex: none;
    display: flex;
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--stroke-strong);
    border-radius: 999px;
    background: oklch(0.97 0.012 85);
  }

  .age-gate-lang button {
    appearance: none;
    min-height: 40px;
    padding: 0 clamp(9px, 2.8vw, 18px);
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--ink-mute);
    font-family: var(--body);
    font-size: clamp(12px, 3.4vw, 13.5px);
    font-weight: 600;
    letter-spacing: 0.02em;
    cursor: pointer;
    transition: background 0.2s ease, color 0.2s ease;
  }

  .age-gate-lang button:hover {
    color: var(--ink);
  }

  .age-gate-lang button.active {
    background: var(--ink);
    color: var(--bg);
  }

  .age-gate-inner {
    max-width: 620px;
    margin-block: auto;
    text-align: center;
  }

  .age-gate-logo {
    display: flex;
    justify-content: center;
    margin-bottom: 24px;
  }

  .age-gate-logo img {
    width: 130px;
    height: auto;
    opacity: 0.92;
    filter: drop-shadow(0 6px 20px rgba(0, 0, 0, 0.12));
  }

  .age-gate-eyebrow {
    margin-bottom: 14px;
    color: var(--accent);
  }

  .age-gate-title {
    font-size: clamp(36px, 5.6vw, 64px);
    margin: 0 0 18px;
    text-wrap: balance;
  }

  .age-gate-sub {
    margin: 0 auto 36px;
    max-width: 480px;
    text-wrap: balance;
  }

  .age-gate-actions {
    display: flex;
    gap: 14px;
    justify-content: center;
    flex-wrap: wrap;
  }

  .age-gate-rule {
    margin: 44px auto 14px;
    max-width: 320px;
  }

  .age-gate-legal {
    font-size: 11px;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--ink-mute);
    text-wrap: balance;
  }

  @media (max-height: 720px) {
    .age-gate-logo {
      margin-bottom: 16px;
    }

    .age-gate-logo img {
      width: 96px;
    }

    .age-gate-title {
      font-size: clamp(34px, 5.6vw, 52px);
    }

    .age-gate-sub {
      margin-bottom: 26px;
    }

    .age-gate-rule {
      margin-top: 26px;
    }
  }

  /* a phone held sideways */
  @media (max-height: 480px) {
    .age-gate-page {
      gap: 10px;
      padding-top: 10px;
    }

    .age-gate-logo {
      display: none;
    }

    .age-gate-title {
      font-size: 34px;
      margin-bottom: 8px;
    }

    .age-gate-sub {
      max-width: none;
      margin-bottom: 18px;
    }

    .age-gate-rule {
      margin: 18px auto 10px;
    }
  }

  @keyframes fadeIn {
    from {
      opacity: 0;
    }
  }
</style>
