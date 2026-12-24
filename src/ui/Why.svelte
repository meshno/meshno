<script lang="ts">
  import { loader, plan, say, sayPlace, supported, texts, type Task } from '../app/plan.svelte';
  import { regionLinesAt } from '../domain/commands';
  import type { CountryFile } from '../domain/country';
  import type { Place } from '../domain/geo';
  import { locate, regionsAt, type Region } from '../domain/regions';
  import { resolveSettings } from '../domain/settings';
  import { pageTexts } from '../text/pages';
  import { story } from '../app/story.svelte';
  import Find from './Find.svelte';
  import Story from './Story.svelte';

  // Why regions (UI-90): its examples from the reader's country, the plan's if it has a place.
  const { onclose }: { onclose: (task?: Task) => void } = $props();
  const t = pageTexts.whyPage;

  interface Bar {
    name: string;
    label: string;
  }
  let reach = $state.raw<{ place: string; bars: Bar[]; hops: number } | null>(null);
  let lookup = $state.raw<{ place: string; lines: string[] } | { refused: true } | null>(null);

  $effect(() => {
    const own = plan.location?.country.file.id;
    void reachOf(own).then((found) => {
      reach = found;
    });
  });

  /** The regions at the country's `reach` place, narrowest first, as far as they reach (UI-90). */
  async function reachOf(own: string | undefined): Promise<typeof reach> {
    const files = await Promise.all(loader.index.map(({ id }) => loader.file(id)));
    const file =
      files.find(({ id, examples }) => id === own && examples.reach) ??
      files.find(({ examples }) => examples.reach);
    const example = file?.examples.reach;
    if (!file || !example) return null;
    const [lat, lon] = example.coordinates;
    const place = { lat, lon };
    const site = await loader.siteFor(place);
    const regions = regionsAt(place, site) ?? [];
    const settings = resolveSettings(file, loader.defaults);
    return { place: example.place, bars: barsOf(file, regions), hops: settings.unscopedHops.value };
  }

  /** Of the levels that reach their neighbours, each the place is in, then the country (ZONE-14). */
  function barsOf(file: CountryFile, regions: Region[]): Bar[] {
    const levels = file.levels.filter(({ join }) => join?.some(({ rule }) => rule === 'near'));
    const country = regions.find(({ level }) => level === 'country');
    return [
      ...levels.toReversed().flatMap((level) => {
        const region = regions.find((one) => one.level === level.id && one.why.kind === 'inside');
        return region
          ? [{ name: region.name, label: t.level(say(region.title), level.label.en) }]
          : [];
      }),
      ...(country ? [{ name: country.name, label: t.all(say(country.title)) }] : []),
    ];
  }

  async function look(place: Place): Promise<void> {
    const site = await loader.siteFor(place);
    const location = locate(place, site);
    const lines = regionLinesAt(place, site);
    lookup = location && lines ? { place: sayPlace(location), lines } : { refused: true };
  }
</script>

{#if story.isOn}
  <Story {onclose} />
{:else}
  <button
    class="link back"
    onclick={() => {
      onclose();
    }}
  >
    {pageTexts.back}
  </button>
  <h1 tabindex="-1">{t.title}</h1>
  <button
    class="small again"
    onclick={() => {
      story.reset();
    }}
  >
    {pageTexts.story.again}
  </button>
  {#each t.intro as text (text)}<p class="lead">{text}</p>{/each}

  {#if reach}
    <section class="reach">
      <h2>{t.reach}</h2>
      <p class="muted">
        {t.reachFor(reach.place)}
        <a
          href="#lookup"
          onclick={(event) => {
            event.preventDefault();
            document.getElementById('lookup')?.scrollIntoView({ behavior: 'smooth' });
          }}
        >
          {t.lookupLink}
        </a>
      </p>
      <ol class="bars">
        {#each reach.bars as bar, i (bar.name)}
          <li>
            <code>{bar.name}</code>
            <span class="track">
              <span class="bar" style:--reach={(i + 1) / (reach.bars.length + 1)}></span><span
                class="label"
              >
                {bar.label}
              </span>
            </span>
          </li>
        {/each}
        <li class="none">
          <code>{t.none}</code>
          <span class="track"><span class="bar"></span></span>
        </li>
      </ol>
      <p class="muted">{t.noneAbout}</p>
    </section>
  {/if}

  {#each t.sections as section (section.title)}
    <section>
      <h2>{section.title}</h2>
      {#each section.text as text (text)}<p>{text}</p>{/each}
    </section>
  {/each}
  {#if reach}
    <section>
      <h2>{t.limitTitle(reach.hops)}</h2>
      {#each t.limit(reach.hops) as text (text)}<p>{text}</p>{/each}
    </section>
  {/if}

  <section>
    <h2 id="lookup">{t.lookupTitle}</h2>
    <p>{t.lookupAbout}</p>
    <Find onchoose={(place: Place) => void look(place)} />
    {#if lookup && 'refused' in lookup}
      <p class="warn" role="status">{texts.find.refused(supported)}</p>
    {:else if lookup}
      <h3>{t.lookupAt(lookup.place)}</h3>
      <pre class="block" lang="en">{lookup.lines.join('\n')}</pre>
    {/if}
  </section>

  <section>
    <h2>{t.startTitle}</h2>
    <p>{t.start}</p>
    <div class="tasks">
      <button
        onclick={() => {
          onclose('repeater');
        }}
      >
        {texts.start.new}
      </button>
      <button
        onclick={() => {
          onclose('existing');
        }}
      >
        {texts.start.existing}
      </button>
      <button
        onclick={() => {
          onclose('companion');
        }}
      >
        {texts.start.companion}
      </button>
    </div>
  </section>
  <button
    class="link back"
    onclick={() => {
      onclose();
    }}
  >
    {pageTexts.back}
  </button>
{/if}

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
  .again {
    justify-self: start;
    margin-bottom: 12px;
  }
  .lead {
    font-size: 0.9375rem;
  }
  /* Each part under a hairline, as the earlier site's. */
  section {
    margin-top: 6px;
    padding-top: 18px;
    border-top: 1px solid var(--line);
  }
  section + section,
  .reach + section {
    margin-top: 10px;
  }
  .reach {
    margin: 8px 0 12px;
    padding: 16px 18px 6px;
    border: 0;
    border-radius: 14px;
    background: var(--sunk);
  }
  .reach h2 {
    font-size: 0.875rem;
    margin-bottom: 2px;
  }
  .bars {
    display: grid;
    gap: 6px;
    margin: 12px 0;
    padding: 0;
    list-style: none;
  }
  .bars li {
    display: grid;
    grid-template-columns: 5.5em 1fr;
    gap: 12px;
    align-items: center;
    font-size: 0.8125rem;
  }
  .bars code {
    color: var(--accent);
  }
  .track {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .bar {
    flex: none;
    width: calc(var(--reach) * 70%);
    height: 6px;
    border-radius: 3px;
    background: var(--accent);
  }
  .label {
    color: var(--muted);
  }
  /* No region: on past every one, not stopping. */
  .none {
    margin-top: 6px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
  }
  .none code {
    color: var(--muted);
  }
  .none .bar {
    flex: 1;
    width: auto;
    background:
      linear-gradient(90deg, var(--accent) 0 60%, transparent 60%),
      repeating-linear-gradient(-60deg, var(--accent) 0 2px, transparent 2px 6px);
    mask: linear-gradient(90deg, #000 85%, transparent);
  }
  .block {
    overflow-x: auto;
    padding: 12px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--paper) 70%, transparent);
    font-size: 0.8125rem;
  }
  .tasks {
    display: grid;
    gap: 8px;
  }
</style>
