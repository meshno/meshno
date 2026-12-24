<script lang="ts">
  import { address, type Notice } from '../app/address.svelte';
  import { supported, texts } from '../app/plan.svelte';
  import { linkTexts as t } from '../text/link';

  // A refused, newer or converted link, in a box at the top until it is closed (UI-26).
  const { notice }: { notice: Notice } = $props();
</script>

<div class="notice" class:warn={notice.kind !== 'converted'} role="alert">
  {#if notice.kind === 'wrong'}<p>{t.refused(notice.key)}</p>
  {:else if notice.kind === 'newer'}<p>{t.newer}</p>
  {:else if notice.kind === 'preview'}<p>{t.preview}</p>
  {:else if notice.kind === 'outside'}<p>{texts.find.refused(supported)}</p>
  {:else if notice.kind === 'failed'}
    <p>
      {t.failed}
      <button class="small" onclick={() => void address.retry()}>{t.retry}</button>
    </p>
  {:else}
    <p>{t.converted}</p>
    {#if notice.dropped.length > 0}
      <p>{t.dropped(texts.list(notice.dropped.map((what) => t.droppedNames[what])))}</p>
    {/if}
    {#if notice.hadSecrets}<p>{t.stillHolds}</p>{/if}
    {#each notice.notes as note (note)}<p>{t.notes[note]}</p>{/each}
  {/if}
  <button
    class="close"
    aria-label={t.close}
    onclick={() => {
      address.close();
    }}
  >
    ×
  </button>
</div>

<style>
  .notice {
    position: relative;
    margin: 0 0 14px;
    padding: 10px 40px 10px 12px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: color-mix(in srgb, var(--paper) 70%, transparent);
    font-size: 0.875rem;
  }
  .notice p {
    margin: 0 0 4px;
  }
  .notice p:last-of-type {
    margin: 0;
  }
  .close {
    position: absolute;
    top: 2px;
    right: 2px;
    width: 44px;
    height: 44px;
    border: 0;
    background: none;
    color: inherit;
    font-size: 1.25rem;
  }
</style>
