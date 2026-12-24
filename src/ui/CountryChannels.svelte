<script lang="ts">
  import names from '../../countries/channels.json';
  import { loader, say } from '../app/plan.svelte';
  import { regionName, type Channel, type CountryFile } from '../domain/country';
  import { knownRegions, type KnownRegion, type Site } from '../domain/regions';
  import { pageTexts } from '../text/pages';

  // The channels a country lists, and the region of each (UI-94).
  const { file, onplace }: { file: CountryFile; onplace: () => void } = $props();
  const t = pageTexts.countriesPage.channels;
  const byRegion: Partial<Record<string, string>> = names;

  const labelOf = (id: string): string => {
    const level = file.levels.find((one) => one.id === id);
    return level ? say(level.label) : id;
  };

  /** Those of a level that have one, by the name of their zone. */
  function ofLevel(id: string, { countries }: Site) {
    const level = file.levels.find((one) => one.id === id);
    const zones = countries[0]?.zones.get(id) ?? [];
    return zones
      .flatMap((zone) => {
        const region = level && regionName(level, zone.code);
        const channel = region && byRegion[region];
        return channel ? [{ title: zone.name, region, channel }] : [];
      })
      .sort((a, b) => a.title.localeCompare(b.title, file.languages[0]));
  }

  function whatOf(channel: Exclude<Channel, { every: string }>, known: Map<string, KnownRegion>) {
    if (channel.note) return say(channel.note);
    if (channel.label) return channel.label;
    const region = 'region' in channel && channel.region ? known.get(channel.region) : undefined;
    return region ? t.all(say(region.title)) : '';
  }

  const loaded = $derived(
    loader.siteOf([file.id]).then((site) => ({ site, known: knownRegions(site) })),
  );
</script>

<p>{t.intro}</p>
<button class="soft" onclick={onplace}>{t.forPlace}</button>
{#await loaded}
  <p class="muted" role="status">{t.loading}</p>
{:then { site, known }}
  <ul>
    {#each file.channels as channel, i (i)}
      <li>
        {#if 'every' in channel}
          {@const all = ofLevel(channel.every, site)}
          {@const others = (site.countries[0]?.zones.get(channel.every)?.length ?? 0) - all.length}
          <details>
            <summary>
              <b>{t.every(labelOf(channel.every))}</b>
              <small>
                {t.such(
                  all.length,
                  all.slice(0, 3).map((one) => `#${one.channel}`),
                )}
              </small>
            </summary>
            <ul>
              {#each all as one (one.region)}
                <li class="row">
                  <span><b class="mono">#{one.channel}</b><small>{one.title}</small></span>
                  <code>{one.region}</code>
                </li>
              {/each}
            </ul>
            {#if others > 0}<p class="muted">{t.others(others)}</p>{/if}
          </details>
        {:else}
          <div class="row">
            <span>
              <b class="mono">#{channel.name}</b>
              <small>{whatOf(channel, known)}</small>
              {#if channel.roam}<small>{t.roam(say(channel.roam))}</small>{/if}
            </span>
            {#if 'region' in channel}
              {#if channel.region}<code>{channel.region}</code>{:else}<small>{t.none}</small>{/if}
            {:else if 'yourOwn' in channel}
              <small class="rule">{t.own(labelOf(channel.yourOwn))}</small>
            {:else}
              <small class="rule">{t.first} <code>{channel.firstOf.join(', ')}</code></small>
            {/if}
          </div>
        {/if}
      </li>
    {/each}
  </ul>
{:catch}
  <p class="warn" role="alert">{t.failed}</p>
{/await}

<style>
  .soft {
    width: 100%;
    margin-bottom: 8px;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 0.875rem;
  }
  li {
    border-bottom: 1px solid var(--line);
  }
  .row {
    display: flex;
    gap: 16px;
    align-items: center;
    justify-content: space-between;
    padding: 8px 0;
  }
  .rule {
    max-width: 50%;
    text-align: right;
  }
  small {
    display: block;
    color: var(--muted);
    font-size: 0.8125rem;
  }
  code {
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  summary {
    padding: 8px 0;
    cursor: pointer;
  }
  summary small {
    padding-left: 1.1em;
  }
  details p {
    padding: 8px 0 8px 1.1em;
    margin: 0;
    font-size: 0.8125rem;
  }
  details ul {
    padding-left: 1.1em;
  }
</style>
