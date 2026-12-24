<script lang="ts">
  import { plan, texts } from '../app/plan.svelte';
  import { defaultRegionOf } from '../domain/commands';
  import { customProblem, MOST_REGIONS } from '../domain/plan';
  import { UNSCOPED_HOPS } from '../domain/settings';
  import { asTree, knownRegions, levelShown, type Region } from '../domain/regions';
  import { sideOf } from '../map/shapes';
  import Choice from './Choice.svelte';
  import Foot from './Foot.svelte';
  import Limits from './Limits.svelte';
  import { levelOf, titleOf, whyOf } from './region-text';

  /** In a running repeater's review, which has its own heading and foot (UI-79). */
  const { inReview = false }: { inReview?: boolean } = $props();
  const t = texts.regions;

  let isLimiting = $state(false);
  let adding = $state('');
  let editing = $state<'unscoped' | 'defaultRegion' | null>(null);

  const own = $derived(plan.location?.country.file.id);
  const known = $derived(knownRegions(plan.site));
  const count = $derived(plan.regions.length + plan.custom.length);
  const problem = $derived(
    adding === ''
      ? null
      : customProblem(adding, [...plan.regions.map(({ name }) => name), ...plan.custom], known),
  );
  /** The limit as a number, the others as words (UI-44). */
  const unscopedSaid = $derived.by(() => {
    const unscoped = plan.settings?.unscoped.value;
    if (unscoped === 'limit') return `≤ ${String(plan.settings?.unscopedHops.value ?? '')}`;
    return texts.settings.values[unscoped ?? ''] ?? '';
  });
  const hopsOffered = $derived.by(() => {
    const now = plan.settings?.unscopedHops.value;
    // One in use that is not offered is shown and kept.
    return now === undefined || UNSCOPED_HOPS.includes(now)
      ? UNSCOPED_HOPS
      : [...UNSCOPED_HOPS, now];
  });
  const defaultChoice = $derived(plan.settings?.defaultRegion.value ?? 'none');
  const defaultName = $derived(
    plan.location ? defaultRegionOf(defaultChoice, plan.regions, plan.location) : null,
  );

  /** One row for each, but for those of one name that are always there: `eu` and `europe`. */
  const rows = $derived.by(() => {
    const list: { region: Region; names: string[]; depth: number }[] = [];
    for (const { region, depth } of asTree(plan.regions)) {
      const same = list.find(
        (row) =>
          region.level === 'always' &&
          row.region.level === 'always' &&
          titleOf(row.region) === titleOf(region),
      );
      if (same) same.names.push(region.name);
      else list.push({ region, names: [region.name], depth });
    }
    return list;
  });

  const unscopedOptions = $derived(
    (['limit', 'pass', 'drop'] as const).map((value) => ({
      value,
      label: texts.settings.values[value] ?? value,
    })),
  );
  const defaultOptions = $derived([
    { value: 'none', label: t.none },
    { value: 'country', label: texts.settings.values.country ?? '' },
    ...(plan.location?.country.file.levels ?? [])
      .filter((level) => level.default)
      .map(({ id, label }) => ({ value: id, label: label.en })),
  ]);

  function add(): void {
    if (adding === '' || problem) return;
    plan.custom = [...plan.custom, adding];
    adding = '';
  }
</script>

<div class="head">
  <h1 tabindex="-1">{t.title}</h1>
  <button
    class="link"
    onclick={() => {
      isLimiting = true;
    }}
  >
    {t.limits}
  </button>
</div>
<p class="muted">{t.about}</p>
<ul class="list">
  {#each rows as { region, names, depth } (region.name)}
    <li>
      <button
        class="row {sideOf(region, own)}"
        class:chosen={names.includes(plan.chosen ?? '')}
        aria-pressed={names.includes(plan.chosen ?? '')}
        style:--depth={Math.max(0, depth - 1)}
        onclick={() => {
          plan.chosen = names.includes(plan.chosen ?? '') ? null : region.name;
        }}
      >
        <span>
          {titleOf(region)}
          <small>
            {[levelShown(titleOf(region), levelOf(region, plan.site.countries)), whyOf(region, own)]
              .filter((text) => text !== '')
              .join(', ')}
          </small>
        </span>
        {#each names as name (name)}<code>{name}</code>{/each}
        <i class="said">{t.show}</i>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      </button>
    </li>
  {/each}
  <li class="setting">
    <span>{t.unscoped}</span>
    <span class="mono">{unscopedSaid}</span>
    {@render editor('unscoped')}
  </li>
  {#if editing === 'unscoped' && plan.settings}
    <li class="edit">
      <Choice
        label={t.unscoped}
        value={plan.settings.unscoped.value}
        options={unscopedOptions}
        onchoose={(value: 'limit' | 'pass' | 'drop') => {
          plan.changed = { ...plan.changed, unscoped: value };
        }}
      />
      {#if plan.settings.unscoped.value === 'limit'}
        <label class="hops">
          {texts.settings.names.unscopedHops}
          <select
            value={plan.settings.unscopedHops.value}
            onchange={({ currentTarget }) => {
              plan.changed = { ...plan.changed, unscopedHops: Number(currentTarget.value) };
            }}
          >
            {#each hopsOffered as hops (hops)}<option value={hops}>{hops}</option>{/each}
          </select>
        </label>
      {/if}
      {#if plan.settings.unscoped.value === 'drop'}
        <p class="warn" role="status">{texts.settings.dropWarning}</p>
      {/if}
    </li>
  {/if}
  <li class="setting">
    <span>{t.default}</span>
    <code>{defaultName ?? t.none}</code>
    {@render editor('defaultRegion')}
  </li>
  {#if editing === 'defaultRegion'}
    <li class="edit">
      <Choice
        label={t.default}
        value={defaultChoice}
        options={defaultOptions}
        onchoose={(value: string) => {
          plan.changed = { ...plan.changed, defaultRegion: value };
        }}
      />
      {#if defaultName === null && defaultChoice !== 'none'}<p class="warn">{t.noneHere}</p>{/if}
    </li>
  {/if}
</ul>
<a
  class="every"
  href="?p=countries"
  onclick={(event) => {
    event.preventDefault();
    plan.openPage('countries');
  }}
>
  {t.every}
</a>

{#snippet editor(name: 'unscoped' | 'defaultRegion')}
  <button
    class="link"
    aria-expanded={editing === name}
    onclick={() => {
      editing = editing === name ? null : name;
    }}
  >
    {editing === name ? t.close : t.edit}
  </button>
{/snippet}

<h2>{t.custom}</h2>
<p class="muted">{t.customAbout}</p>
{#if plan.custom.length > 0}
  <ul>
    {#each plan.custom as name (name)}
      <li class="row">
        <code>{name}</code>
        <button
          class="small"
          onclick={() => {
            plan.custom = plan.custom.filter((one) => one !== name);
          }}
        >
          {t.remove}
        </button>
      </li>
    {/each}
  </ul>
{/if}
<form
  onsubmit={(event) => {
    event.preventDefault();
    add();
  }}
>
  <input
    type="text"
    aria-label={t.custom}
    autocomplete="off"
    spellcheck="false"
    bind:value={adding}
    aria-invalid={problem !== null}
  />
  <button class="small" disabled={adding === '' || problem !== null}>{t.add}</button>
</form>
<div role="status">
  {#if problem}<p class="warn">{t.customProblems[problem]}</p>{/if}
</div>

{#if !inReview}<Foot
    back={texts.frame.back}
    onback={() => {
      plan.go('name');
    }}
    next={t.next}
    onnext={() => {
      plan.go('send');
    }}
    why={!plan.isReady
      ? plan.failed
        ? texts.frame.failed
        : texts.frame.loading
      : count > MOST_REGIONS
        ? t.tooMany(count)
        : null}
  />{/if}

{#if isLimiting}
  <Limits
    onclose={() => {
      isLimiting = false;
    }}
  />
{/if}

<style>
  .every {
    justify-self: start;
    color: var(--accent);
    font-size: 0.875rem;
    font-weight: 600;
    text-decoration: none;
  }
  ul {
    list-style: none;
    margin: 0 0 12px;
    padding: 0;
  }
  .list {
    /* The rows' text inset and own space above and below; the opened choices keep to them. */
    --inset: 12px;
    --space: 9px;
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
  }
  .list li + li {
    border-top: 1px solid var(--line);
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 37px;
    padding: 0 var(--inset);
    font-size: 0.875rem;
    border: 0;
    border-radius: 0;
    text-align: left;
  }
  button.row {
    padding-left: calc(var(--inset) + var(--depth) * 16px);
    /* As its shape is drawn on the map. */
    --shown: var(--accent);
  }
  .row.near {
    --shown: var(--near);
  }
  .row.across {
    --shown: var(--warn);
  }
  button.row > span {
    flex: 1;
    min-width: 0;
  }
  .near code,
  .across code {
    color: var(--shown);
  }
  code {
    font-size: 0.8rem;
  }
  svg {
    flex: none;
    width: 20px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.8;
    opacity: 0.55;
  }
  button.row:hover {
    background: var(--sunk);
  }
  button.row:hover svg {
    opacity: 1;
  }
  .row.chosen,
  .row.chosen:hover {
    background: color-mix(in srgb, var(--shown) 16%, transparent);
    box-shadow: inset 4px 0 var(--shown);
  }
  .row.chosen svg {
    opacity: 1;
    stroke: var(--shown);
  }
  .row.chosen circle {
    fill: var(--shown);
  }
  button.row:focus-visible {
    outline-offset: -3px;
  }
  small {
    color: var(--muted);
    font-size: inherit;
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
  }
  .list {
    background: color-mix(in srgb, var(--paper) 45%, transparent);
  }
  .setting {
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: var(--space) var(--inset);
    font-size: 0.875rem;
  }
  .edit {
    display: grid;
    gap: var(--space);
    padding: var(--space) var(--inset);
  }
  .hops {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .hops select {
    width: 7rem;
  }
  .edit > :global(:last-child) {
    margin-bottom: 0;
  }
  /* The choices fade in as they open (UI-15). */
  @media (prefers-reduced-motion: no-preference) {
    .edit {
      animation: show 0.26s var(--ease);
    }
  }
  .setting > :first-child {
    flex: 1;
  }
  h2 {
    margin: 14px 0 8px;
    font-size: 0.875rem;
    font-weight: 600;
  }
  form {
    display: flex;
    gap: 8px;
    margin-bottom: 12px;
  }
</style>
