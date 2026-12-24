<script lang="ts">
  import { loader, say } from '../app/plan.svelte';
  import type { CountryFile } from '../domain/country';
  import { resolveSettings } from '../domain/settings';
  import { pageTexts } from '../text/pages';
  import { GROUPS, nameOf, sayCountryValue } from './setting-text';

  // The countries side by side (UI-92): what differs, or all of it.
  const { files }: { files: CountryFile[] } = $props();
  const t = pageTexts.countriesPage.compare;
  let isAll = $state(false);

  const countries = $derived(
    files.map((file) => ({ file, settings: resolveSettings(file, loader.defaults) })),
  );

  const labelOf = ({ levels }: CountryFile, id: string): string => {
    const level = levels.find((one) => one.id === id);
    return level ? say(level.label) : id;
  };
  /** The template with its codes in words, as `NO-(postcode or kommune) (place)`. */
  const templateOf = (file: CountryFile): string =>
    file.naming.template.replace(/\{([^}]*)\}/g, (_, codes: string) => {
      if (codes === 'place') return `(${file.naming.upperCase ? t.place.toUpperCase() : t.place})`;
      return `(${codes
        .split('|')
        .map((id) => labelOf(file, id))
        .join(t.or)})`;
    });

  const rows = $derived([
    {
      name: t.regions,
      values: files.map(({ levels }) =>
        [...new Set(levels.flatMap(({ tag, label }) => (tag === null ? [] : [say(label)])))].join(
          ', ',
        ),
      ),
    },
    { name: t.names, values: files.map(templateOf) },
    ...GROUPS.flatMap(({ names }) => names).map((name) => ({
      name: name === 'unscopedHops' ? t.hops : nameOf(name),
      values: countries.map(({ file, settings }) => sayCountryValue(name, settings, file.levels)),
    })),
    {
      name: t.timing,
      values: countries.map(({ settings }) =>
        settings.timing.from === 'country' ? t.ownTiming : t.usualTiming,
      ),
    },
  ]);
  const differs = ({ values }: { values: string[] }): boolean => new Set(values).size > 1;
</script>

<p class="muted about">{isAll ? t.aboutAll : t.about}</p>
<div class="table">
  <table>
    <thead>
      <tr>
        <th scope="col">{t.what}</th>
        {#each files as { id, names } (id)}<th scope="col">{say(names)}</th>{/each}
      </tr>
    </thead>
    <tbody>
      {#each rows.filter((row) => isAll || differs(row)) as row (row.name)}
        <tr class:differs={isAll && differs(row)}>
          <th scope="row">{row.name}</th>
          {#each row.values as value, i (i)}
            <td data-country={say(files[i]?.names ?? '')}>{value}</td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>
<button
  aria-pressed={isAll}
  onclick={() => {
    isAll = !isAll;
  }}
>
  {isAll ? t.differing : t.all}
</button>

<style>
  .about {
    margin-top: 12px;
  }
  table {
    width: 100%;
    margin-bottom: 12px;
    border-collapse: collapse;
    font-size: 0.875rem;
  }
  th,
  td {
    padding: 8px 10px 8px 0;
    border-bottom: 1px solid var(--line);
    text-align: left;
    vertical-align: top;
    overflow-wrap: anywhere;
  }
  thead th {
    font-weight: 600;
  }
  tbody th {
    width: 28%;
    color: var(--muted);
    font-weight: 400;
  }
  .differs {
    background: var(--soft);
  }
  /* A phone has no room for the columns: each country is a line under what it is about. */
  @media (max-width: 720px) {
    thead {
      position: absolute;
      clip-path: inset(50%);
    }
    tr {
      display: block;
      padding: 8px 0;
      border-bottom: 1px solid var(--line);
    }
    tbody th,
    td {
      display: flex;
      gap: 12px;
      width: auto;
      padding: 2px 0;
      border: 0;
    }
    tbody th {
      color: var(--ink);
      font-weight: 600;
    }
    td::before {
      flex: 0 0 80px;
      color: var(--muted);
      content: attr(data-country);
    }
  }
</style>
