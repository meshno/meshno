<script lang="ts">
  import { existing } from '../text/mesh';
  import { plan, sayPlace } from '../app/plan.svelte';
  import { remote, pathText } from '../app/remote.svelte';
  import { reviewing } from '../app/review.svelte';
  import { shownCommand } from '../app/send.svelte';
  import Find from './Find.svelte';
  import Outcome from './Outcome.svelte';
  import Foot from './Foot.svelte';
  import Row from './Row.svelte';
  import { shownOf } from './rows';
  import { valueOf } from '../domain/review';

  // Guided: the head, then the rows and what will happen (UI-76 to UI-78, MESH-60, MESH-71 to MESH-75).
  const { onregions }: { onregions: () => void } = $props();
  const t = existing;
  const read = $derived(remote.read);
  const repeater = $derived(remote.repeater);
  const standing = $derived(read?.standing ?? null);
  /** Where the place came from; one the user gave is where it was put (MESH-75, MESH-76). */
  const from = $derived(
    standing?.from === 'none' || reviewing.isMoved ? t.place.chosen : t.place.advert,
  );
  const path = $derived(repeater ? pathText(repeater) : '');
  let isMoving = $state(false);
  // A new place found or picked ends the move, and the review shows what it changes (UI-76).
  $effect.pre(() => {
    if (plan.place) isMoving = false;
  });

  const rows = $derived(reviewing.result?.rows ?? []);
  /** Owner info read and empty: shown with why it is worth setting (UI-77, MESH-60). */
  const isOwnerUnset = $derived.by(() => {
    const owner = reviewing.values.get('get owner.info');
    return !!owner?.startsWith('> ') && valueOf(owner).trim() === '';
  });
  /**
   * What differs, and what is not known yet; the rest is already right (UI-77, MESH-68). Timing is
   * always among the changes (TIME-10).
   */
  const isOpenRow = (row: (typeof rows)[number]): boolean =>
    row.id === 'timing' ||
    (row.id === 'ownerInfo' && isOwnerUnset) ||
    row.differs ||
    row.toRead.length > 0 ||
    reviewing.asked.has(row.id) ||
    reviewing.edited.has(row.id);
  const changing = $derived(rows.filter(({ differs }) => differs));
  const open = $derived(rows.filter(isOpenRow));
  const right = $derived(rows.filter((row) => !isOpenRow(row)));
  const ticked = $derived(rows.filter(({ ticked: is }) => is));
  const send = $derived(reviewing.result?.send ?? []);
  /** The regions it would hold: those for this spot, and those kept. */
  const after = $derived.by(() => {
    const spot = [...plan.regions.map(({ name }) => name), ...plan.custom];
    const kept = (reviewing.table?.regions ?? [])
      .map(({ name }) => name)
      .filter((name) => !reviewing.removed.has(name) && !spot.includes(name));
    return { spot: spot.length, kept: kept.length };
  });
  /** `Norway (no)`: the country file's name with the code, where the region is one of the spot's. */
  const named = (code: string): string => {
    const region = plan.regions.find(({ name }) => name === code);
    const title = region && (typeof region.title === 'string' ? region.title : region.title.en);
    return title ? `${title} (${code})` : code;
  };
  const shown = (row: (typeof rows)[number]) =>
    shownOf(row, {
      table: reviewing.table,
      name: repeater?.name ?? '',
      after,
      named,
      tunedNow: reviewing.tunedNow,
    });

  /** UI-78. */
  const next = $derived.by(() => {
    if (ticked.length === 0) return t.nothing;
    // After a run, what is ticked is what is left to try again (UI-83).
    if (reviewing.outcome) return t.tryAgain(ticked.length);
    const text = (ticked.some(({ tunes }) => tunes) ? t.tuneAndSend : t.send)(ticked.length);
    return ticked.some(({ restarts }) => restarts) ? t.andRestart(text) : text;
  });
</script>

{#if reviewing.outcome}<Outcome />{/if}
<h1 class="name" tabindex="-1">{repeater?.name ?? ''}</h1>
{#if read}
  <p class="muted">
    {#if plan.location}{sayPlace(plan.location)} ({from}) ·{/if}
    {t.firmware(read.version.shown)} · {path}
    {#if read.upSeconds !== null}· {t.uptime(read.upSeconds)}{/if}
    {#if plan.place}·
      <button class="link" aria-expanded={isMoving} onclick={() => (isMoving = !isMoving)}>
        {t.move}
      </button>
    {/if}
  </p>
  {#if read.table === null}<p class="warn">{t.tableUnread}</p>{/if}
  {#if !plan.place || isMoving}
    <Find isMoving={!!plan.place} />
  {:else}
    <p class="count">
      <strong>{t.changes(changing.length)}</strong> · {t.tickedToSend(ticked.length)}
    </p>
    <ul class="rows">
      {#each open as row (row.id)}<Row {row} shown={shown(row)} {onregions} />{/each}
    </ul>
    {#if right.length > 0}
      <details>
        <summary>{t.alreadyRight}</summary>
        <ul class="rows">
          {#each right as row (row.id)}<Row {row} shown={shown(row)} {onregions} />{/each}
        </ul>
      </details>
    {/if}
    {#if send.length > 0}
      <details>
        <summary>{t.toSend}</summary>
        <ol class="lines terminal terminal-lines">
          {#each send as line, i (i)}<li><code>{shownCommand(line, false)}</code></li>{/each}
        </ol>
      </details>
    {/if}
  {/if}
{/if}
<Foot
  back={reviewing.outcome ? t.another : t.backToList}
  onback={() => {
    void remote.backToList();
  }}
  next={plan.place && !isMoving ? next : undefined}
  onnext={() => void reviewing.send()}
  why={ticked.length === 0 && plan.place ? t.nothing : null}
/>

<style>
  .name {
    font-family: 'IBM Plex Mono', ui-monospace, monospace;
    font-size: 1.5rem;
    font-weight: 500;
  }
  .count {
    margin: 16px 0 0;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--line);
    color: var(--muted);
  }
  .count strong {
    color: var(--ink);
  }
  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  summary {
    min-height: 44px;
    padding: 10px 0;
    cursor: pointer;
  }
  code {
    font-family: 'IBM Plex Mono', ui-monospace, monospace;
    overflow-wrap: anywhere;
  }
</style>
