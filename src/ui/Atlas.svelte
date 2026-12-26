<script lang="ts">
  import { untrack } from 'svelte';
  import { atlas } from '../app/atlas.svelte';
  import { loader, plan, say, sayPlace, texts, type Task } from '../app/plan.svelte';
  import type { Level, Zone } from '../domain/country';
  import type { Box, Place } from '../domain/geo';
  import { levelShown, type Region } from '../domain/regions';
  import { reachesOf } from '../map/mosaic';
  import { pageTexts } from '../text/pages';
  import Find from './Find.svelte';
  import { levelOf, titleOf, whyOf } from './region-text';

  // A country's regions, a level at a time (UI-93); the map shows the same.
  interface Props {
    country: string;
    /** The pin is in another country. */
    oncountry: (id: string) => void;
    onstart: (place: Place, task?: Task) => void;
  }
  const { country: id, oncountry, onstart }: Props = $props();
  const t = pageTexts.countriesPage.regions;

  $effect(() => {
    plan.isExploring = true;
    return () => {
      plan.isExploring = false;
      atlas.unpin();
    };
  });
  let hasFailed = $state(false);
  $effect(() => {
    hasFailed = false;
    const isLinked = untrack(() => atlas.wanted !== null);
    atlas
      .load(id)
      .then(() => {
        // Where the user's own repeater is, if it is here.
        if (!isLinked && !atlas.pin && plan.place && plan.location?.country.file.id === id)
          pin(plan.place);
      })
      .catch(failed);
  });
  function failed(error: unknown): void {
    hasFailed = true;
    reportError(error);
  }
  /** A new one each time a place was found: its list closes. */
  let search = $state(0);
  function pin(place: Place): void {
    search++;
    atlas.put(place).catch(failed);
  }

  const country = $derived(atlas.country?.file.id === id ? atlas.country : null);
  const level = $derived(atlas.level);
  const region = $derived(atlas.region);

  /** Levels of one name are told apart by a region of each. */
  function labelOf(one: Level): string {
    const label = say(one.label);
    const isShared = atlas.levels.filter((other) => say(other.label) === label).length > 1;
    const [zone] = country?.zones.get(one.id) ?? [];
    return isShared && zone ? t.as(label, one.tag?.replace('{code}', zone.code) ?? '') : label;
  }

  /** Who carries one of the level, in words. */
  const rules = $derived.by((): string[] => {
    if (!level || !country) return [];
    const { near, abroad, radius, beside } = reachesOf(level, country, loader.defaults);
    const has = (rule: string): boolean => level.join?.some((one) => one.rule === rule) ?? false;
    if (has('nearest')) return [t.nearest];
    const of = level.join?.find((one) => one.rule === 'beside')?.of;
    const other = country.file.levels.find((one) => one.id === of);
    return [
      t.inside,
      ...(near > 0 ? [t.near(near, abroad)] : abroad > 0 ? [t.abroad(abroad)] : []),
      ...(radius > 0 ? [t.radius(radius)] : []),
      ...(beside > 0 && other ? [t.beside(say(other.label), beside)] : []),
    ];
  });

  let sought = $state('');
  const found = $derived.by(() => {
    const words = sought.trim().toLowerCase();
    return atlas.regions
      .map((one) => ({ name: one.name, title: titleOf(one) }))
      .filter((one) => `${one.title} ${one.name}`.toLowerCase().includes(words))
      .sort((a, b) => a.title.localeCompare(b.title, country?.file.languages[0]));
  });

  /** To the region alone, with nothing of a plan (LINK-10). */
  const link = $derived(
    region ? plan.urlOf('countries', { country: id, region: region.name }).replace(/#.*/, '') : '',
  );
  /** What every repeater in the country carries beside those with ground. */
  const always = $derived(
    country ? [country.file.tag, ...country.file.always.map((one) => one.region)].join(', ') : '',
  );

  const zone = $derived(region?.zone && 'groups' in region.zone ? region.zone : null);
  const within = $derived(zone ? atlas.regionsOf(zone.groups) : []);
  const contains = $derived(zone ? atlas.regionsOf(zone.members) : []);

  let heading = $state<HTMLElement>();
  // The answer is read from its top, also after a search from the end of the last; on a phone the head
  // of the page gives way to it.
  $effect(() => {
    const isNarrow = matchMedia('(max-width: 720px)').matches;
    if (atlas.placed) heading?.scrollIntoView({ block: isNarrow ? 'start' : 'nearest' });
  });
  const home = $derived(atlas.location?.country.file ?? null);
  $effect(() => {
    if (home && home.id !== id) oncountry(home.id);
  });
  /** What it is inside, the smallest first, up to its country and what all have; then the nearest. */
  const given = $derived.by(() => {
    const sizeOf = ({ ground }: Zone): number => {
      const boxes = [...ground].flatMap(({ area }) => (area ? [area.box] : []));
      const [west, south, east, north] = [0, 1, 2, 3].map((side) => {
        const sides = boxes.map((box) => box[side] ?? 0);
        return side < 2 ? Math.min(...sides) : Math.max(...sides);
      }) as Box;
      return (east - west) * (north - south);
    };
    const width = ({ zone }: Region): number => (zone && 'ground' in zone ? sizeOf(zone) : 0);
    const kmOf = ({ why }: Region): number => ('km' in why ? why.km : -1);
    const rank = ({ level, why }: Region): number =>
      why.kind === 'always' ? 2 : why.kind !== 'inside' ? 3 : level === 'country' ? 1 : 0;
    const rows: { region: Region; names: string[] }[] = [];
    for (const region of atlas.given.toSorted(
      (a, b) => rank(a) - rank(b) || kmOf(a) - kmOf(b) || width(a) - width(b),
    )) {
      // `eu` and `europe` are one.
      const same = rows.find(
        (row) =>
          rank(row.region) === 2 && rank(region) === 2 && titleOf(row.region) === titleOf(region),
      );
      if (same) same.names.push(region.name);
      else rows.push({ region, names: [region.name] });
    }
    return rows;
  });

  let copied = $state<string | null>(null);
  async function copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      copied = text;
    } catch {
      copied = null;
    }
  }
</script>

{#snippet links(list: typeof within)}
  <p class="links">
    {#each list as one (one.name)}
      <button
        class="small"
        onclick={() => {
          atlas.show(one.level, one.name);
        }}
      >
        {one.title}
        {#if one.title !== one.name}<code>{one.name}</code>{/if}
      </button>
    {/each}
  </p>
{/snippet}

{#snippet asking()}
  <p class="hint">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21s-6.5-5.7-6.5-11a6.5 6.5 0 0 1 13 0c0 5.3-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.2" />
    </svg>
    <span>{atlas.pin ? t.again : t.hint}</span>
  </p>
  {#key search}<Find onchoose={pin} isBare />{/key}
{/snippet}

{#if hasFailed}<p class="warn" role="alert">{t.failed}</p>{/if}
{#if atlas.pin}
  <button
    class="link all"
    onclick={() => {
      atlas.unpin();
    }}
  >
    {t.unpin}
  </button>
  {#if atlas.location && home}
    <h2 bind:this={heading}>{sayPlace(atlas.location)}</h2>
    <p aria-live="polite">{t.given(atlas.given.length)}</p>
    <ul>
      {#each given as { region: one, names } (one.name)}
        <li>
          <button
            class="quiet row"
            aria-pressed={names.includes(atlas.chosen ?? '')}
            onclick={() => {
              atlas.chosen = names.includes(atlas.chosen ?? '') ? null : one.name;
            }}
          >
            <span>
              {titleOf(one)}
              <small>
                {[
                  levelShown(titleOf(one), levelOf(one, atlas.pinSite?.countries ?? [])),
                  whyOf(one, home.id),
                ]
                  .filter((text) => text !== '')
                  .join(', ')}
              </small>
            </span>
            <code>{names.join(', ')}</code>
          </button>
        </li>
      {/each}
    </ul>
    <button
      class="filled start"
      onclick={() => {
        if (atlas.pin) onstart(atlas.pin);
      }}
    >
      {t.start}
    </button>
  {:else}
    <p role="status">{t.outside(texts.list(loader.index.map(({ names }) => say(names))))}</p>
  {/if}
  {@render asking()}
{:else if !country || !level}
  {@render asking()}
  <p class="muted" role="status">{t.loading}</p>
{:else if region}
  <button
    class="link all"
    onclick={() => {
      atlas.chosen = null;
    }}
  >
    {t.all}
  </button>
  {#key region.name}
    <h2
      tabindex="-1"
      {@attach (heading: HTMLElement) => {
        heading.focus();
      }}
    >
      {titleOf(region)}
    </h2>
  {/key}
  <p class="name">
    <code>{region.name}</code>
    <button class="small" onclick={() => void copy(region.name)}>
      {copied === region.name ? t.copied : t.copy}
    </button>
    <button class="small" onclick={() => void copy(link)}>
      {copied === link ? t.copied : t.copyLink}
    </button>
  </p>
  <p>
    {t.is(say(country.file.names), labelOf(level))}
    {level.about ? say(level.about) : ''}
  </p>
  <p>{t.scoped(region.name)}</p>
  <p>
    {t.system(say(country.file.names), always)}
    <button
      class="link"
      onclick={() => {
        plan.openPage('why');
      }}
    >
      {pageTexts.why}
    </button>
  </p>
  {#if atlas.middle}
    {@const middle = atlas.middle}
    <h3>{t.setUp}</h3>
    <p>{t.setUpAbout}</p>
    <div class="tasks">
      <button
        class="filled"
        onclick={() => {
          onstart(middle);
        }}
      >
        {t.start}
      </button>
      <button
        onclick={() => {
          onstart(middle, 'companion');
        }}
      >
        {t.companion}
      </button>
    </div>
  {/if}
  <h3>{t.who}</h3>
  <p>{rules.join(' ')}</p>
  {#if within.length > 0}
    <h3>{t.within}</h3>
    {@render links(within)}
  {/if}
  {#if contains.length > 0}
    <h3>{t.contains(contains.length)}</h3>
    {@render links(contains)}
  {/if}
  {@render asking()}
{:else}
  {@render asking()}
  <h2>{t.every(say(country.file.names))}</h2>
  <div class="levels" role="group" aria-label={t.level}>
    {#each atlas.levels as one (one.id)}
      <button
        class="small"
        aria-pressed={one.id === level.id}
        onclick={() => {
          sought = '';
          atlas.show(one.id);
        }}
      >
        {labelOf(one)}
      </button>
    {/each}
  </div>
  <p>{level.about ? say(level.about) : ''} {rules.join(' ')}</p>
  <p class="muted">
    {t.always(say(country.file.names), always)}
  </p>
  <input
    type="search"
    placeholder={t.search(atlas.regions.length)}
    aria-label={t.search(atlas.regions.length)}
    bind:value={sought}
  />
  <ul>
    {#each found as { name, title } (name)}
      <li>
        <button
          class="quiet row"
          onclick={() => {
            atlas.chosen = name;
          }}
        >
          <span>{title}</span>{#if title !== name}<code>{name}</code>{/if}
        </button>
      </li>
    {:else}
      <li class="muted">{t.none}</li>
    {/each}
  </ul>
{/if}

<style>
  .levels,
  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0 0 12px;
  }
  .levels [aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--soft);
    font-weight: 600;
  }
  .all {
    font-size: 0.875rem;
    text-decoration: none;
  }
  h2 {
    margin: 14px 0 6px;
    font-size: 1.25rem;
  }
  /* It is read from here, with the way back over it; it is nothing to press. */
  h2[tabindex] {
    scroll-margin-top: 48px;
    outline: none;
  }
  h3 {
    margin: 14px 0 4px;
    font-size: 0.875rem;
  }
  .name {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    margin: 4px 0 12px;
  }
  input {
    width: 100%;
  }
  ul {
    margin: 8px 0 12px;
    padding: 0;
    list-style: none;
  }
  .row {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 40px;
    padding: 4px 6px;
    border-bottom: 1px solid var(--line);
    border-radius: 0;
    font-weight: 400;
    text-align: left;
  }
  .row[aria-pressed='true'] {
    background: var(--soft);
  }
  .row small {
    display: block;
    color: var(--muted);
    font-size: 0.8125rem;
  }
  .hint {
    display: flex;
    gap: 10px;
    align-items: center;
    margin: 0;
    font-weight: 600;
  }
  .hint svg {
    flex: none;
    width: 24px;
    fill: none;
    stroke: var(--accent);
    stroke-width: 2;
  }
  .tasks {
    display: grid;
    gap: 8px;
    margin-bottom: 14px;
  }
  .start {
    width: 100%;
    margin: 12px 0 18px;
  }
  .row code {
    color: var(--muted);
  }
</style>
