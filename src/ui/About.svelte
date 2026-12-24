<script lang="ts">
  import { version } from '../../package.json';
  import leanQr from '../../node_modules/lean-qr/LICENSE?raw';
  import mapLibre from '../../node_modules/maplibre-gl/LICENSE.txt?raw';
  import svelte from '../../node_modules/svelte/LICENSE.md?raw';
  import plex from '../../node_modules/@fontsource/ibm-plex-sans/LICENSE?raw';
  import { loader, plan } from '../app/plan.svelte';
  import type { CountryFile } from '../domain/country';
  import { MAP_HOST } from '../map/host';
  import { pageTexts } from '../text/pages';

  // About (UI-91): what the site is, each country's (CTRY-08), what is sent where, and licences.
  const { onclose }: { onclose: () => void } = $props();
  const t = pageTexts.aboutPage;
  const LICENCES = [
    ['lean-qr', leanQr],
    ['MapLibre GL JS', mapLibre],
    ['Svelte', svelte],
    ['IBM Plex', plex],
  ] as const;

  let files = $state.raw<CountryFile[]>([]);
  $effect(() => {
    void Promise.all(loader.index.map(({ id }) => loader.file(id))).then((loaded) => {
      files = loaded;
    });
  });

  /** The default delays, by the neighbours each row is for (TIME-01). */
  const rows = $derived.by(() => {
    const timing = loader.defaults.settings.timing as [number, number, number, number][];
    return timing.map((row, i) => {
      const next = timing[i + 1];
      const [, tx, direct, rx] = row;
      // As TIME-04 writes them.
      return {
        from: t.from(row[0], next ? next[0] - 1 : null),
        delays: [tx.toFixed(1), direct.toFixed(1), String(rx)],
      };
    });
  });
</script>

<button class="link back" onclick={onclose}>{pageTexts.back}</button>
<h1 tabindex="-1">{t.title}</h1>
{#each t.intro as text (text)}<p>{text}</p>{/each}
<p>{t.sent(MAP_HOST)}</p>

<h2>{t.testedTitle}</h2>
<p>{t.tested}</p>

<h2>{t.timingTitle}</h2>
<p>{t.timing}</p>
<table>
  <thead>
    <tr>
      {#each t.timingHead as head (head)}<th>{head}</th>{/each}
    </tr>
  </thead>
  <tbody>
    {#each rows as row (row.from)}
      <tr>
        <td>{row.from}</td>{#each row.delays as delay, i (i)}<td>{delay}</td>{/each}
      </tr>
    {/each}
  </tbody>
</table>

{#each files as file (file.id)}
  <section>
    <h2>{t.countryTitle(file.names.en)}</h2>
    <p>{file.about.summary.en} {file.about.convention.en} {t.reviewed(file.about.reviewed)}</p>
    <ul class="links">
      {#each file.community as one (one.url)}
        <li>
          <a href={one.url} target="_blank" rel="noopener">{one.label.en} →</a>{#if one.for}
            <span class="muted">{one.for.en}</span>{/if}
        </li>
      {/each}
    </ul>
  </section>
{/each}

<p>
  <a
    href="?p=countries"
    onclick={(event) => {
      event.preventDefault();
      plan.openPage('countries');
    }}
  >
    {t.countries}
  </a>
</p>

<h2>{t.mistakeTitle}</h2>
<p>{t.mistake} <a href={t.contact}>{t.email}</a></p>
<p>
  {t.earlier}
  {#each t.earlierUrls as [name, url], i (url)}{i > 0 ? ', ' : ''}<a
      href={url}
      target="_blank"
      rel="noopener"
    >
      {name}
    </a>{/each}
</p>

<h2>{t.thanksTitle}</h2>
<dl>
  {#each t.thanks as { what, who } (what)}<dt>{what}</dt>
    <dd>{who}</dd>{/each}
</dl>
{#each files as file (file.id)}
  <h3>{t.sourcesTitle(file.names.en)}</h3>
  <dl>
    {#each file.sources as source (source.what.en)}
      <dt>{source.what.en}</dt>
      <dd>
        <a href={source.url} target="_blank" rel="noopener">{source.name}</a>{#if source.licence}, {#if source.licenceUrl}<a
              href={source.licenceUrl}
              target="_blank"
              rel="noopener"
            >
              {source.licence}
            </a>{:else}{source.licence}{/if}{/if}{#if source.credit}. {source.credit}{/if}
      </dd>
    {/each}
  </dl>
{/each}

<details>
  <summary>{t.licencesTitle}</summary>
  {#each LICENCES as [name, text] (name)}
    <h3>{name}</h3>
    <pre>{text}</pre>
  {/each}
</details>
<p class="muted">
  {t.version(version)}
  <a href={t.sourceUrl} target="_blank" rel="noopener">{t.source}</a>
</p>
<button class="link back" onclick={onclose}>{pageTexts.back}</button>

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
  a {
    color: var(--accent);
    font-weight: 600;
    text-decoration: none;
  }
  /* Each part under a hairline, as the earlier site's. */
  h2 {
    margin-top: 18px;
    padding-top: 18px;
    border-top: 1px solid var(--line);
  }
  section h2 {
    margin-top: 18px;
  }
  th {
    color: var(--muted);
    font-weight: 600;
  }
  table {
    width: 100%;
    margin-bottom: 12px;
    border-collapse: collapse;
    font-size: 0.875rem;
  }
  th,
  td {
    padding: 4px 6px;
    border-bottom: 1px solid var(--line);
    text-align: left;
  }
  .links {
    display: grid;
    gap: 6px;
    margin: 0 0 12px;
    padding: 0;
    list-style: none;
    font-size: 0.875rem;
  }
  .links .muted {
    margin-left: 6px;
  }
  h3 {
    margin-top: 18px;
  }
  details {
    margin: 18px 0 8px;
    font-size: 0.875rem;
  }
  summary {
    color: var(--accent);
    font-weight: 600;
    cursor: pointer;
  }
  dl {
    display: grid;
    gap: 2px 0;
    font-size: 0.875rem;
  }
  dt {
    margin-top: 6px;
    color: var(--muted);
  }
  dd {
    margin: 0;
  }
  pre {
    overflow-x: auto;
    font-size: 0.75rem;
    white-space: pre-wrap;
  }
</style>
