<script lang="ts">
  import { texts } from '../app/plan.svelte';
  import { remote } from '../app/remote.svelte';

  // The companion, its battery and the repeater, under the steps (UI-71, MESH-05, MESH-16).
  const t = texts.existing;
  const line = $derived.by(() => {
    const { battery } = remote;
    return [
      t.connected(remote.name ?? t.companion),
      battery ? t.battery(battery.volts.toFixed(2), battery.percent) : null,
      remote.repeater?.name ?? null,
    ]
      .filter((part) => part !== null)
      .join(' · ');
  });
</script>

{#if remote.isConnected}
  <p class="line">{line}</p>
  {#if remote.battery?.isLow}<p class="warn" role="alert">{t.lowBattery}</p>{/if}
  {#if remote.isOldCompanion}<p class="warn">{t.oldCompanion(remote.version ?? '')}</p>{/if}
{/if}

<style>
  .line {
    margin: 8px var(--pad) 0;
    color: var(--muted);
    font-size: 0.8125rem;
  }
  .line::before {
    content: '';
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 6px;
    border-radius: 50%;
    background: var(--accent);
  }
  .warn {
    margin: 6px var(--pad) 0;
    font-size: 0.8125rem;
  }
</style>
