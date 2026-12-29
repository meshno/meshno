<script lang="ts">
  import { address } from '../app/address.svelte';
  import { fileUrlOf, loader, plan, say, type Task } from '../app/plan.svelte';
  import { atlas } from '../app/atlas.svelte';
  import type { CountryFile } from '../domain/country';
  import type { Place } from '../domain/geo';
  import { resolveSettings } from '../domain/settings';
  import { pageTexts } from '../text/pages';
  import Atlas from './Atlas.svelte';
  import Choice from './Choice.svelte';
  import CountryChannels from './CountryChannels.svelte';
  import CountryCompare from './CountryCompare.svelte';
  import CountryNames from './CountryNames.svelte';
  import { GROUPS, nameOf, sayCountryValue } from './setting-text';

  // Countries (UI-92): what each country's file says, in words, for whoever wants to know or correct it.
  const {
    onclose,
    onstart,
  }: { onclose: (task?: Task) => void; onstart: (place: Place, task?: Task) => void } = $props();
  const t = pageTexts.countriesPage;

  /** Not an id: those are two letters. */
  const COMPARE = 'compare';
  const TABS = ['regions', 'names', 'channels', 'settings', 'about'] as const;
  /** What a link asks for; what is not one of ours is as if left out. */
  const asked = new URLSearchParams(location.search);
  let tab = $state(TABS.find((one) => one === asked.get('tab')) ?? 'regions');

  let files = $state.raw<CountryFile[]>([]);
  $effect(() => {
    void Promise.all(loader.index.map(({ id }) => loader.file(id))).then((loaded) => {
      files = loaded;
    });
  });

  atlas.wanted =
    asked.has('region') || asked.has('level')
      ? { level: asked.get('level'), region: asked.get('region') }
      : null;
  let chosen = $state(asked.get('country'));
  let isComparing = $state(asked.get('country') === COMPARE);
  /** The country chosen is the pin's. */
  let isPins = $state(false);
  /** The reader's: chosen, else the plan's, else by their language, else the first. */
  const file = $derived.by(() => {
    const own = chosen ?? plan.location?.country.file.id;
    const language = navigator.language.slice(0, 2);
    return (
      files.find(({ id }) => id === own) ??
      files.find(({ languages }) => languages[0] === language) ??
      files[0]
    );
  });

  /** The region or level chosen, with its country; not what a pin gets until one is pressed. */
  const picked = $derived.by((): { country: string; region?: string; level?: string } | null => {
    if (!file || tab !== 'regions') return null;
    const country = file.id;
    const { wanted, region, level, levels } = atlas;
    if (wanted?.region) return { country, region: wanted.region };
    if (wanted?.level) return { country, level: wanted.level };
    if (atlas.pin) {
      const one = atlas.picked;
      // The country's own and those of all have no page.
      const hasPage = one && one.level !== 'country' && one.level !== 'always';
      return hasPage ? { country: one.country, region: one.name } : null;
    }
    if (atlas.country?.file.id !== country) return null;
    if (region) return { country, region: region.name };
    return level && level !== levels[0] ? { country, level: level.id } : null;
  });

  // What is shown is in the address, to be linked, but not a country known from a place (LINK-10).
  $effect(() => {
    if (!file || plan.page !== 'countries' || address.opening !== null) return;
    // Only one chosen, not what a pin gets.
    const isPlaces = isPins || (chosen !== file.id && plan.location !== null);
    const shown = isComparing
      ? { country: COMPARE }
      : {
          ...(!isPlaces && { country: file.id }),
          ...(tab !== 'regions' && { tab }),
          ...picked,
        };
    history.replaceState(history.state, '', plan.urlOf('countries', shown));
  });

  const { sourceUrl } = pageTexts.aboutPage;
  const path = $derived(`countries/${file?.id ?? ''}.json`);
  const settings = $derived(file && resolveSettings(file, loader.defaults));

  function onkeydown(event: KeyboardEvent): void {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key] ?? 0;
    if (step === 0) return;
    event.preventDefault();
    tab = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length] ?? 'regions';
    document.getElementById(`countries-${tab}`)?.focus();
  }
</script>

<button
  class="link back"
  onclick={() => {
    onclose();
  }}
>
  {pageTexts.back}
</button>
<h1 tabindex="-1">{t.title}</h1>
{#if isComparing || tab !== 'regions'}<p>{t.intro}</p>{/if}

{#if file && settings}
  <Choice
    label={t.choose}
    value={isComparing ? COMPARE : file.id}
    options={[
      ...files.map(({ id, names }) => ({ value: id, label: say(names) })),
      ...(files.length > 1 ? [{ value: COMPARE, label: t.compare.choose }] : []),
    ]}
    onchoose={(id: string) => {
      isComparing = id === COMPARE;
      // A pin holds on to its country.
      atlas.unpin();
      atlas.wanted = null;
      isPins = false;
      if (!isComparing) chosen = id;
    }}
  />
{/if}
{#if isComparing}
  <CountryCompare {files} />
{:else if file && settings}
  <div class="tabs" role="tablist" tabindex="-1" aria-label={say(file.names)} {onkeydown}>
    {#each TABS as one (one)}
      <button
        id={`countries-${one}`}
        role="tab"
        aria-selected={tab === one}
        aria-controls="countries-panel"
        tabindex={tab === one ? 0 : -1}
        onclick={() => {
          tab = one;
        }}
      >
        {t.tabs[one]}
      </button>
    {/each}
  </div>

  <div id="countries-panel" role="tabpanel" aria-labelledby={`countries-${tab}`}>
    {#if tab === 'regions'}
      <Atlas
        country={file.id}
        {onstart}
        oncountry={(id: string) => {
          chosen = id;
          isPins = true;
        }}
      />
    {:else if tab === 'names'}
      <CountryNames {file} />
    {:else if tab === 'channels'}
      <CountryChannels
        {file}
        onplace={() => {
          onclose('companion');
        }}
      />
    {:else if tab === 'settings'}
      <p class="muted">{t.settingsAbout(say(file.names))}</p>
      {#each GROUPS as { id, names } (id)}
        <h2>{t.groups[id]}</h2>
        <dl>
          {#each names as name (name)}
            {@const { from, source, why } = settings[name]}
            <div class:own={from === 'country'}>
              <dt>{nameOf(name)}</dt>
              <dd>
                <b>{sayCountryValue(name, settings, file.levels)}</b>
                {#if from === 'country'}<span class="chip">{say(file.names)}</span>{/if}
                {#if why}<small>{say(why)}</small>{/if}
                {#if source}
                  <small>
                    {#if source.startsWith('https://')}
                      {t.from}
                      <a href={source} target="_blank" rel="noopener">{new URL(source).host}</a>
                    {:else}{t.from} {source}{/if}
                  </small>
                {/if}
              </dd>
            </div>
          {/each}
          {#if id === 'radio' && file.radio.band}
            <div>
              <dt>{t.limits}</dt>
              <dd>
                <b>{t.band(file.radio.band, file.radio.maxDutyCycle, file.radio.maxErpDbm)}</b>
                {#if file.radio.source}<small>{t.from} {file.radio.source}</small>{/if}
              </dd>
            </div>
          {/if}
        </dl>
      {/each}
      <h2>{t.timing}</h2>
      <p class="muted">{t.timingAbout}</p>
      <table>
        <thead>
          <tr>
            {#each pageTexts.aboutPage.timingHead as head (head)}<th scope="col">{head}</th>{/each}
          </tr>
        </thead>
        <tbody>
          {#each settings.timing.value as [from, tx, direct, rx], i (from)}
            {@const next = settings.timing.value[i + 1]}
            <tr>
              <td>{pageTexts.aboutPage.from(from, next ? next[0] - 1 : null)}</td>
              <td>{tx.toFixed(1)}</td>
              <td>{direct.toFixed(1)}</td>
              <td>{rx}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p>{say(file.about.summary)}</p>
      <p>{say(file.about.convention)} {pageTexts.aboutPage.reviewed(file.about.reviewed)}</p>
      <h2>{t.community}</h2>
      <ul>
        {#each file.community as one (one.url)}
          <li>
            <a href={one.url} target="_blank" rel="noopener">{say(one.label)} →</a>
            {#if one.for}<span class="muted">{say(one.for)}</span>{/if}
          </li>
        {/each}
      </ul>
      <h2>{pageTexts.aboutPage.sourcesTitle(say(file.names))}</h2>
      <dl>
        {#each file.sources as source (source.what.en)}
          <div>
            <dt>{say(source.what)}</dt>
            <dd>
              <a href={source.url} target="_blank" rel="noopener">{source.name}</a>
              {#if source.licence}
                <small>
                  {#if source.licenceUrl}
                    <a href={source.licenceUrl} target="_blank" rel="noopener">{source.licence}</a>
                  {:else}{source.licence}{/if}
                </small>
              {/if}
              {#if source.credit}<small>{source.credit}</small>{/if}
            </dd>
          </div>
        {/each}
      </dl>
    {/if}
  </div>

  <h2>{t.wrong}</h2>
  <p>{t.wrongAbout}</p>
  <ul>
    <li>
      <a
        href={`countries/editor.html?country=${file.id}&tab=${tab}`}
        target="_blank"
        rel="noopener"
      >
        {t.correct} →
      </a>
      <span class="muted">{t.correctAbout}</span>
    </li>
    <li>
      <a href={t.mail(pageTexts.aboutPage.contact, say(file.names), t.tabs[tab])}>
        {pageTexts.aboutPage.email}
      </a>
    </li>
    <li>
      <a href={t.reportUrl(sourceUrl, say(file.names), t.tabs[tab])} target="_blank" rel="noopener">
        {t.report} →
      </a>
      <span class="muted">{t.reportAbout}</span>
    </li>
    <li>
      <a href={`${sourceUrl}/edit/main/${path}`} target="_blank" rel="noopener">
        {t.editFile(`${file.id}.json`)} →
      </a>
      <span class="muted">{t.editFileAbout}</span>
    </li>
    <li>
      <a href={`${sourceUrl}/commits/main/${path}`} target="_blank" rel="noopener">{t.changes} →</a>
    </li>
  </ul>
  <p class="muted">
    {t.raw}
    <a href={fileUrlOf(`${file.id}.json`)} target="_blank" rel="noopener">{file.id}.json</a>
  </p>
{/if}
<button
  class="link back"
  onclick={() => {
    onclose();
  }}
>
  {pageTexts.back}
</button>

<style>
  .back {
    justify-self: start;
    margin: 0 0 12px;
    font-size: 0.875rem;
    font-weight: 500;
    text-align: left;
    text-decoration: none;
  }
  h1 {
    font-size: 1.75rem;
    line-height: 1.15;
    letter-spacing: -0.015em;
  }
  h2 {
    margin: 20px 0 4px;
    font-size: 1rem;
  }
  a {
    color: var(--accent);
    font-weight: 600;
    text-decoration: none;
  }
  .tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    margin: 12px 0 14px;
    border-bottom: 1px solid var(--line);
  }
  [role='tab'] {
    min-height: 44px;
    padding: 0 10px;
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    color: var(--muted);
    font-size: 0.9375rem;
  }
  @media (max-width: 720px) {
    [role='tab'] {
      flex: 1 0 auto;
      padding: 0 4px;
      font-size: 0.8125rem;
    }
  }
  [role='tab'][aria-selected='true'] {
    border-bottom-color: var(--accent);
    color: var(--ink);
    font-weight: 600;
  }
  dl {
    margin: 0;
    font-size: 0.875rem;
  }
  dl > div {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
    gap: 2px 12px;
    padding: 8px 0;
    border-bottom: 1px solid var(--line);
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
  }
  dd b {
    font-weight: 600;
  }
  small {
    display: block;
    margin-top: 2px;
    color: var(--muted);
    font-size: 0.8125rem;
  }
  /* What the country has decided stands out from what all share. */
  .chip {
    margin-left: 6px;
    padding: 1px 8px;
    border-radius: 10px;
    color: var(--accent);
    background: var(--soft);
    font-size: 0.75rem;
    font-weight: 600;
  }
  ul {
    display: grid;
    gap: 6px;
    margin: 0 0 12px;
    padding: 0;
    list-style: none;
    font-size: 0.875rem;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.875rem;
  }
  th,
  td {
    padding: 4px 6px;
    border-bottom: 1px solid var(--line);
    text-align: left;
    font-variant-numeric: tabular-nums;
  }
  th {
    color: var(--muted);
    font-weight: 600;
  }
</style>
