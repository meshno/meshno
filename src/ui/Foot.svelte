<script lang="ts">
  interface Props {
    back: string;
    onback: () => void;
    next?: string | undefined;
    onnext?: () => void;
    /** What keeps it from going on (UI-06). */
    why?: string | null;
  }
  const { back, onback, next, onnext, why = null }: Props = $props();
</script>

<div class="foot">
  {#if why}<p class="warn" role="status">{why}</p>{/if}
  <div>
    <button onclick={onback}>{back}</button>
    {#if next}<button class="filled" disabled={why !== null} onclick={onnext}>{next}</button>{/if}
  </div>
</div>

<style>
  .foot {
    flex: none;
    position: sticky;
    bottom: 0;
    margin: auto calc(-1 * var(--pad, 22px)) 0;
    padding: 12px var(--pad, 22px);
    border-top: 1px solid var(--line);
    background: color-mix(in srgb, var(--paper) 86%, transparent);
    backdrop-filter: blur(20px) saturate(1.6);
  }
  div > div {
    display: flex;
    gap: 10px;
  }
  .filled {
    flex: 1 1 auto;
    padding-inline: 12px;
    white-space: nowrap;
  }
  div > div button:not(.filled) {
    flex: 0 1 auto;
    padding-inline: 14px;
  }
  p {
    margin: 0 0 8px;
    font-size: 0.8125rem;
  }
</style>
