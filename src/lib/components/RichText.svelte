<script>
  import { parseBlocks } from '$lib/rich-text.js';

  /** Text from data/*.json, with the formatting described in rich-text.js. */
  let { text } = $props();

  const blocks = $derived(parseBlocks(text));
</script>

{#snippet line(spans)}{#each spans as span}{#if span.bold && span.italic}<strong><em>{span.text}</em></strong>{:else if span.bold}<strong>{span.text}</strong>{:else if span.italic}<em>{span.text}</em>{:else}{span.text}{/if}{/each}{/snippet}

{#each blocks as block}
  {#if block.items}
    <ul>
      {#each block.items as item}<li>{@render line(item)}</li>{/each}
    </ul>
  {:else}
    <p>{@render line(block.spans)}</p>
  {/if}
{/each}

<style>
  p,
  li {
    white-space: pre-line;
  }

  ul {
    padding-left: 1.2em;
  }

  strong {
    font-weight: 600;
    color: var(--ink);
  }
</style>
