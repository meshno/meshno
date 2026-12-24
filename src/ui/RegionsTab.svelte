<script lang="ts">
  import { sendTexts } from '../text/send';
  import { existing } from '../text/mesh';
  import { remote } from '../app/remote.svelte';
  import { reviewing } from '../app/review.svelte';
  import { plan, texts } from '../app/plan.svelte';
  import Foot from './Foot.svelte';
  import Regions from './Regions.svelte';

  // Regions: what it becomes, as UI-44 and UI-45; what would be removed, with ticks; what stays
  // (UI-79, MESH-101, REG-14, REG-15).
  const { onguided }: { onguided: () => void } = $props();
  const t = sendTexts;
  const e = existing;
  // The map draws nothing until a region is lit, as in the new repeater's step (MAP-30).
  $effect(() => {
    plan.isListing = true;
    return () => {
      plan.isListing = false;
    };
  });
  /** How many of the spot's regions it lacks, when it holds none of them (UI-79). */
  const missing = $derived.by(() => {
    const has = new Set(reviewing.table?.regions.map(({ name }) => name) ?? []);
    const count = plan.regions.length;
    return reviewing.table && count > 0 && plan.regions.every(({ name }) => !has.has(name))
      ? count
      : 0;
  });
  const titleOf = (title: string | { en: string }): string =>
    typeof title === 'string' ? title : title.en;
</script>

{#if missing > 0}<p class="warn">{e.regionsMissing(missing)}</p>{/if}
<Regions inReview />
{#if reviewing.failed}<p class="warn">{texts.frame.failed}</p>{/if}
{#if reviewing.removable.length > 0}
  <section>
    <h3>{t.removeTitle}</h3>
    <p class="muted">{t.removeAbout}</p>
    <ul>
      {#each reviewing.removable as { region, wider, isDefault } (region.name)}
        <li>
          <label>
            <input
              type="checkbox"
              checked={reviewing.removed.has(region.name)}
              disabled={isDefault}
              onchange={({ currentTarget }) => {
                reviewing.untickRemoval(region.name, currentTarget.checked);
              }}
            />
            <span><code>{region.name}</code> {titleOf(region.title)}</span>
          </label>
          {#if wider}<p class="muted">{t.wider}</p>{/if}
          {#if isDefault}<p class="muted">{t.isDefault}</p>{/if}
        </li>
      {/each}
    </ul>
  </section>
{/if}
{#if reviewing.staying.length > 0}
  <h3>{t.stayingTitle}</h3>
  <p><code>{reviewing.staying.join(', ')}</code></p>
{/if}
<Foot
  back={e.backToList}
  onback={() => void remote.backToList()}
  next={e.toGuided}
  onnext={onguided}
/>

<style>
  h3 {
    margin: 16px 0 6px;
    font-size: 0.9375rem;
    font-weight: 600;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li label {
    display: flex;
    gap: 10px;
    align-items: center;
    min-height: 40px;
    font-size: 0.875rem;
    font-weight: 400;
  }
  li p {
    margin: 0 0 6px 30px;
  }
  code {
    font-family: 'IBM Plex Mono', ui-monospace, monospace;
  }
</style>
