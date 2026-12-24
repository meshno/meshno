<script lang="ts">
  import { untrack } from 'svelte';
  import { loader, plan, say, sayPlace, supported, texts } from '../app/plan.svelte';
  import type { Place } from '../domain/geo';
  import { locate } from '../domain/regions';
  import { resolveSettings } from '../domain/settings';
  import { coordinateOf, placeIn, search, type Found, type SearchIndex } from '../domain/search';
  import { hasSerial } from '../app/serial';

  // A pin for a place; a hash for a postcode.
  const ICON_PLACE =
    'M12 21s-6.5-5.7-6.5-11a6.5 6.5 0 0 1 13 0c0 5.3-6.5 11-6.5 11ZM12 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4Z';
  const ICON_ZONE = 'M9 4 7 20M17 4l-2 16M4.5 9h16M3.5 15h16';

  // With `onchoose`, a lookup that leaves the plan as it is (UI-90): the place goes to it alone.
  // `isMoving`: a running repeater with a place, moved (UI-76, MESH-76).
  // `isBare`: the field alone, where what is around it says the rest (UI-93).
  interface Props {
    onchoose?: (place: Place) => void;
    isMoving?: boolean;
    isBare?: boolean;
  }
  const { onchoose, isMoving = false, isBare = false }: Props = $props();
  const t = texts.find;
  const SHOWN = 6;
  const SEEN = 'arrived-seen';
  /** The country's band, as its frequency's whole MHz; unnamed before a place is chosen. */
  const mhz = $derived(
    plan.location
      ? Math.floor(resolveSettings(plan.location.country.file, plan.site.defaults).frequency.value)
      : null,
  );
  const hasFold = $derived(!onchoose && plan.task === 'repeater');
  /** The fold is open on the first visit to a new repeater; storage that throws is no visit. */
  const isFirstVisit = untrack((): boolean => {
    if (!hasFold) return false;
    try {
      const isFirst = localStorage.getItem(SEEN) === null;
      localStorage.setItem(SEEN, '1');
      return isFirst;
    } catch {
      return true;
    }
  });

  let text = $state('');
  let index = $state.raw<SearchIndex | null>(null);
  let isLoading = $state(false);
  let hasFailed = $state(false);
  let noDevice = $state(false);
  let at = $state(0);
  let examples = $state('');

  const coordinate = $derived(coordinateOf(text));
  const result = $derived(
    index && !coordinate ? search(index, text, SHOWN) : { found: [] as Found[], more: false },
  );
  /** Where each is, once its country is there (ZONE-85). */
  let where = $state.raw(new Map<Found, string>());

  $effect(() => {
    const [first] = loader.index;
    if (!first) return;
    loader.file(first.id).then(
      ({ examples: { place, coordinates } }) => {
        examples = t.example(place, coordinates);
      },
      // Without its file there is no example to give; the search says what failed.
      () => undefined,
    );
  });

  $effect(() => {
    const { found } = result;
    let isCurrent = true;
    // One that cannot be described says its country, as before its country came (ZONE-85).
    const said = async (one: Found) =>
      [one, await describe(one).catch(() => one.country), await counted(one)] as const;
    void Promise.all(found.map(said)).then((list) => {
      if (isCurrent)
        where = new Map(list.map(([one, at, count]) => [one, count ? `${at} · ${count}` : at]));
    });
    return () => {
      isCurrent = false;
    };
  });

  async function describe(found: Found): Promise<string> {
    const place = await placeOf(found);
    if (!place) return found.country;
    const location = locate(place, await loader.siteFor(place));
    return location ? sayPlace(location) : '';
  }

  /** How many of a level have its name, in the level's own words from its country's file. */
  async function counted({ country, count }: Found): Promise<string> {
    if (!count) return '';
    const file = await loader.file(country).catch(() => null);
    const label = file?.levels.find(({ id }) => id === count.level)?.label;
    return label ? t.count(count.n, say(label)) : '';
  }

  async function placeOf({ country, target }: Found): Promise<Place | null> {
    if (target.kind === 'place') return target.at;
    const site = await loader.siteOf([country], [country]);
    const zone = site.countries[0]?.zones
      .get(target.level)
      ?.find(({ code }) => code === target.code);
    return zone?.area ? placeIn(zone.area) : null;
  }

  async function loadNames(): Promise<void> {
    if (index || isLoading) return;
    isLoading = true;
    hasFailed = false;
    try {
      index = await loader.searchIndex();
    } catch {
      hasFailed = true;
    } finally {
      isLoading = false;
    }
  }

  async function choose(place: Place | null): Promise<void> {
    if (onchoose) {
      if (place) onchoose(place);
      return;
    }
    // Not if the user has gone on since.
    if (place && (await plan.put(place)) && plan.step === 'find') plan.go(plan.firstStep);
  }

  function onkeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') at = Math.min(at + 1, result.found.length - 1);
    else if (event.key === 'ArrowUp') at = Math.max(at - 1, 0);
    else if (event.key === 'Enter') {
      const found = result.found[at];
      if (coordinate) void choose(coordinate);
      else if (found) void placeOf(found).then(choose);
    } else return;
    event.preventDefault();
  }

  function device(): void {
    noDevice = !('geolocation' in navigator);
    if (noDevice) return;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => void choose({ lat: coords.latitude, lon: coords.longitude }),
      () => {
        noDevice = true;
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }
</script>

{#if onchoose}
  <!-- The page has its heading. -->
{:else if plan.task === 'companion'}
  <h1 class="large" tabindex="-1">{texts.companion.title}</h1>
  <p>{texts.companion.about}</p>
{:else if plan.task === 'existing'}
  <h2>{isMoving ? texts.existing.moving : texts.existing.where}</h2>
  <p>{isMoving ? texts.existing.movingAbout : texts.existing.whereAbout}</p>
{:else}
  <h1 class="large" tabindex="-1">{t.title}</h1>
  <p>{t.about}</p>
  <p class="muted">{t.needs}</p>
  {#if !hasSerial()}<p class="warn">{t.noSerial}</p>{/if}
{/if}

<div class="box">
  <div class="field">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" />
    </svg>
    <input
      id="find"
      type="search"
      role="combobox"
      aria-label={t.label}
      placeholder={t.label}
      autocomplete="off"
      spellcheck="false"
      aria-expanded={result.found.length > 0}
      aria-controls="found"
      aria-activedescendant={result.found.length > 0 ? `found-${String(at)}` : undefined}
      bind:value={text}
      onfocus={loadNames}
      oninput={() => {
        at = 0;
        plan.isRefused = false;
        void loadNames();
      }}
      {onkeydown}
    />
  </div>
  <ul id="found" role="listbox" aria-label={t.label}>
    {#if coordinate}
      <li role="option" aria-selected="true">
        <button class="quiet" onclick={() => choose(coordinate)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON_PLACE} /></svg>
          <span class="mono">{coordinate.lat}, {coordinate.lon}</span>
        </button>
      </li>
    {/if}
    {#each result.found as found, i (found)}
      <li id={`found-${String(i)}`} role="option" aria-selected={i === at}>
        <button class="quiet" tabindex="-1" onclick={() => placeOf(found).then(choose)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={found.target.kind === 'zone' ? ICON_ZONE : ICON_PLACE} />
          </svg>
          <span class="text">
            <strong>
              {found.name}
              {#if found.alias}<span class="plain">({found.alias})</span>{/if}
              {#if found.target.kind === 'zone' && !found.count}
                <span class="mono plain">{found.target.code}</span>
              {/if}
            </strong>
            <small>
              {where.get(found) ?? ''}
            </small>
          </span>
        </button>
      </li>
    {/each}
  </ul>
</div>
<div role="status">
  {#if isLoading}<p class="muted">{t.searching}</p>
  {:else if hasFailed}
    <p class="warn">
      {texts.frame.failed}
      <button class="small" onclick={loadNames}>{texts.frame.retry}</button>
    </p>
  {:else if text.trim() !== '' && index && !coordinate && result.found.length === 0}
    <p class="muted">{t.none}</p>
  {:else if result.more}<p class="muted">{t.more}</p>{/if}
  {#if plan.isRefused}<p class="warn">{t.refused(supported)}</p>{/if}
  {#if noDevice}<p class="warn">{t.noDevice}</p>{/if}
</div>

{#if text.trim() === '' && !isBare}<p class="muted">{examples}</p>{/if}

{#if !onchoose}
  <p class="or"><span>{t.or}</span></p>
  <div class="two">
    <button onclick={device}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="1.5" /><path
          d="M12 2v4M12 18v4M2 12h4M18 12h4"
        />
      </svg>{t.device}
    </button>
    <button
      onclick={() => {
        plan.isRefused = false;
        plan.isPicking = true;
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2Z" /><path d="M9 4v14M15 6v14" />
      </svg>{t.pick}
    </button>
  </div>
{/if}
{#if hasFold}
  <!-- Open on the first visit (UI-40); after that, this browser remembers it was seen. -->
  <details class="arrived" open={isFirstVisit}>
    <summary>{t.arrived}</summary>
    <ol>
      {#each t.arrivedSteps(mhz) as step (step)}<li>{step}</li>{/each}
    </ol>
  </details>
{/if}
{#if !isBare}<p class="muted">{t.supported(supported)}</p>{/if}

<style>
  .arrived {
    margin: 16px 0 8px;
    font-size: 0.875rem;
  }
  .arrived summary {
    min-height: 44px;
    padding: 10px 0;
    color: var(--accent);
    cursor: pointer;
  }
  .arrived li {
    margin-bottom: 6px;
  }
  .large {
    font-size: 1.875rem;
    line-height: 1.1;
    letter-spacing: -0.02em;
  }
  /* The field and its results are one panel. */
  .box {
    margin-top: 16px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--field);
    overflow: hidden;
  }
  .box:focus-within {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent);
  }
  .field {
    position: relative;
  }
  .field svg {
    position: absolute;
    top: 50%;
    left: 16px;
    width: 20px;
    translate: 0 -50%;
    color: var(--muted);
  }
  #find {
    min-height: 56px;
    padding-left: 48px;
    border: 0;
    border-radius: 0;
    background: transparent;
    font-size: 1.1rem;
    box-shadow: none;
  }
  #find::placeholder {
    color: var(--muted);
  }
  svg {
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }
  .two button {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
  }
  .two svg {
    width: 20px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  ul:empty {
    display: none;
  }
  li {
    border-top: 1px solid var(--line);
  }
  li button {
    display: flex;
    gap: 12px;
    align-items: center;
    width: 100%;
    min-height: 56px;
    padding: 6px 12px;
    border: 0;
    border-radius: 0;
    text-align: left;
  }
  li button svg {
    flex: none;
    box-sizing: content-box;
    width: 18px;
    padding: 7px;
    border-radius: 8px;
    background: var(--sunk);
    color: var(--accent);
  }
  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .plain {
    font-weight: normal;
  }
  li[aria-selected='true'] button {
    background: var(--soft);
  }
  small {
    color: var(--muted);
  }
  .or {
    display: flex;
    align-items: center;
    gap: 12px;
    color: var(--muted);
    font-size: 0.8125rem;
  }
  .or::before,
  .or::after {
    content: '';
    flex: 1;
    border-top: 1px solid var(--line);
  }
  .two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-bottom: 12px;
  }
</style>
