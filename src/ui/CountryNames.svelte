<script lang="ts">
  import { loader, plan, say } from '../app/plan.svelte';
  import { kmOf, type CountryFile, type NamingSource } from '../domain/country';
  import type { Place } from '../domain/geo';
  import { NAME_BYTES, piecesOf, repeaterName, suggestPart } from '../domain/names';
  import { locate } from '../domain/regions';
  import { pageTexts } from '../text/pages';

  // How a country names its repeaters (UI-94), with names as the site gives them there.
  const { file }: { file: CountryFile } = $props();
  const t = pageTexts.countriesPage.naming;

  const labelOf = (id: string): string => {
    const level = file.levels.find((one) => one.id === id);
    return level ? say(level.label) : id;
  };

  /** The plan's place first, where it is in the country, then the country's own examples. */
  async function examplesOf({ id, examples }: CountryFile, own: Place | null) {
    const [site, places] = await Promise.all([loader.siteOf([id], [id]), loader.places(id)]);
    const [lat = 0, lon = 0] = examples.coordinates.split(',').map(Number);
    const others = [examples.story, examples.reach].flatMap((one) =>
      one ? [{ lat: one.coordinates[0], lon: one.coordinates[1] }] : [],
    );
    const found = [...(own ? [own] : []), { lat, lon }, ...others].flatMap((place) => {
      const location = locate(place, site);
      if (!location) return [];
      const part = suggestPart(place, location, places, site.defaults);
      const { name, problems } = repeaterName(part, place, location);
      return problems.length > 0 ? [] : [{ name, pieces: piecesOf(part, place, location) }];
    });
    return found.filter(({ name }, i) => found.findIndex((one) => one.name === name) === i);
  }
  const examples = $derived(examplesOf(file, plan.place));

  function saySource({ from, km, maxRank, notNamed, unlessSharedBy }: NamingSource): string {
    if (from !== 'places') return t.zone(labelOf(from), unlessSharedBy ?? null);
    const within = km === undefined ? null : kmOf(km, file, loader.defaults);
    return t.nearest(maxRank ?? null, within, notNamed ? labelOf(notNamed) : null);
  }
</script>

{#await examples}
  <p class="muted" role="status">{t.loading}</p>
{:then [first, ...others]}
  {#if first}
    <p class="name mono">
      {#each first.pieces as { text, is }, i (i)}<span
          class:code={is !== null && is.length > 0}
          class:place={!is}
        >
          {text}
        </span>{/each}
    </p>
    <dl>
      {#each first.pieces as { text, is }, i (i)}
        {#if text.trim() !== '' && (i === 0 || !is || is.length > 0)}
          <div>
            <dt class="mono" class:code={is !== null && is.length > 0} class:place={!is}>{text}</dt>
            <dd>
              {is === null
                ? t.place
                : is.length > 0
                  ? t.code(is.map(labelOf))
                  : t.always(say(file.names))}
            </dd>
          </div>
        {/if}
      {/each}
    </dl>
  {/if}
  {#if others.length > 0}
    <h2>{t.more}</h2>
    <ul>
      {#each others as { name } (name)}<li class="mono">{name}</li>{/each}
    </ul>
  {/if}
{:catch}
  <p class="warn" role="alert">{t.failed}</p>
{/await}

<h2>{t.from}</h2>
<ol>
  {#each file.naming.place as source, i (i)}<li>{saySource(source)}</li>{/each}
</ol>
<p>{t.other}</p>
<h2>{t.limits}</h2>
<p>{t.bytes(NAME_BYTES)} {t.refused} {file.naming.upperCase ? t.capitals : ''}</p>

<style>
  .name {
    margin: 4px 0 8px;
    font-size: 1.375rem;
    font-weight: 600;
  }
  .code {
    color: var(--accent);
  }
  .place {
    text-decoration: underline;
    text-decoration-color: var(--accent);
    text-underline-offset: 5px;
  }
  dl,
  ul,
  ol {
    margin: 0;
    font-size: 0.875rem;
  }
  dl > div {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    gap: 12px;
    padding: 8px 0;
    border-bottom: 1px solid var(--line);
  }
  dt {
    font-weight: 600;
  }
  dd {
    margin: 0;
  }
  h2 {
    margin: 20px 0 4px;
    font-size: 1rem;
  }
  ul {
    display: grid;
    gap: 4px;
    padding: 0;
    list-style: none;
  }
  ol {
    display: grid;
    gap: 4px;
    padding-left: 1.3em;
  }
</style>
