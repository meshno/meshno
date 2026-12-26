<script lang="ts">
  import { tick } from 'svelte';
  import { demos, type Demo } from '../app/demo.svelte';
  import { loader, plan, say, texts, type Task } from '../app/plan.svelte';
  import { regionsAt } from '../domain/regions';
  import { resolveSettings } from '../domain/settings';
  import { pageTexts } from '../text/pages';

  // Why regions (UI-90): its text, with demos on the map of what it says. They begin at a place in the
  // reader's country, the plan's or else their language's, or in the first that has one.
  const { onclose }: { onclose: (task?: Task) => void } = $props();
  const t = pageTexts.whyPage;

  interface Told {
    place: string;
    bars: { name: string; label: string }[];
    hops: number;
    /** To where the direct message goes. */
    friend: string;
  }
  let told = $state.raw<Told | null>(null);

  $effect(() => {
    let isGone = false;
    tell(plan.location?.country.file.id).then((found) => {
      if (isGone || !found) return;
      told = found;
      demos.country = found.country;
    }, reportError);
    return () => {
      isGone = true;
      demos.reset();
    };
  });

  async function tell(own: string | undefined): Promise<(Told & { country: string }) | null> {
    const files = await Promise.all(loader.index.map(({ id }) => loader.file(id)));
    const having = files.filter(({ examples }) => examples.story);
    const language = navigator.language.slice(0, 2);
    const file =
      having.find(({ id }) => id === own) ??
      having.find(({ languages }) => languages[0] === language) ??
      having[0];
    const story = file?.examples.story;
    if (!file || !story) return null;
    const [lat, lon] = story.coordinates;
    const regions = regionsAt({ lat, lon }, await loader.siteFor({ lat, lon })) ?? [];
    const labels = new Map(file.levels.map(({ id, label }) => [id, say(label)]));
    return {
      country: file.id,
      place: story.place,
      bars: story.regions.flatMap((one) =>
        regions
          .filter(({ name }) => name === one)
          .map(({ name, title, level }) => {
            const label = labels.get(level);
            return { name, label: label ? t.level(say(title), label) : t.all(say(title)) };
          }),
      ),
      friend: story.friend.place,
      hops: resolveSettings(file, loader.defaults).unscopedHops.value,
    };
  }

  /** What was pressed keeps its place in the sheet, and moves only as far as its demo is out of view. */
  async function play(
    demo: Demo,
    { currentTarget }: { currentTarget: HTMLElement },
  ): Promise<void> {
    const body = currentTarget.closest('.body');
    const top = (): number =>
      currentTarget.getBoundingClientRect().top - (body?.getBoundingClientRect().top ?? 0);
    const before = top();
    demos.now = demo;
    await tick();
    // The numbers of a demo above it are gone, which Safari does not make up for.
    body?.scrollBy(0, top() - before);
    // On a phone the sheet goes down for the map first.
    const moves = currentTarget.closest('main')?.getAnimations() ?? [];
    await Promise.allSettled(moves.map(({ finished }) => finished));
    const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
    currentTarget
      .closest('.demo')
      ?.scrollIntoView({ block: 'nearest', behavior: isStill ? 'instant' : 'smooth' });
  }

  /** What the other button of a pair is called. */
  function otherOf(demo: Demo): string {
    return demo.kind === 'limit' && demo.isLimited ? t.demo.unlimited : t.demo.limited;
  }
</script>

{#snippet count(kind: 'reach' | 'limit')}
  <!-- Read out once, when it is over. -->
  <div class="count" role="status" aria-busy={demos.now?.kind === kind && !demos.isOver}>
    {#if demos.now?.kind === kind}
      {@const { repeated, airtime, collisions } = demos.result}
      <div>
        <b>{repeated}</b>
        {t.demo.repeated(repeated)}
      </div>
      <div><b>{t.demo.airtime(airtime)}</b> {t.demo.airtimeAbout}</div>
      <!-- The ring is as on the map. -->
      <div class="lost"><b>{collisions}</b> {t.demo.collisions(collisions)}</div>
      {#if demos.other}
        {@const { repeated, airtime, collisions } = demos.other}
        <div>
          {t.demo.other(otherOf(demos.now), repeated, t.demo.airtime(airtime), collisions)}
        </div>
      {/if}
      {#if demos.abroad.length > 0}
        <div>{t.demo.abroad(texts.list(demos.abroad))}</div>
      {/if}
    {/if}
  </div>
{/snippet}

{#snippet going()}
  <div class="count" role="status" aria-busy={demos.now?.kind === 'trip' && !demos.isOver}>
    {#if demos.now?.kind === 'trip' && demos.going}
      {@const { hops, of, end } = demos.going}
      <div><b>{hops}</b> {t.demo.hops(of)}</div>
      {#if end}
        <div class:lost={end === 'lost'}><b>{t.demo[end]}</b></div>
      {/if}
    {/if}
  </div>
{/snippet}

{#snippet choice(name: string, demo: Demo, isOn: boolean)}
  <button
    class="small"
    disabled={!demos.isReady}
    aria-pressed={isOn}
    onclick={(event) => {
      void play(demo, event);
    }}
  >
    {name}
  </button>
{/snippet}

{#snippet bar(region: string | null, share: number, label: string)}
  <li>
    <button
      class:none={region === null}
      disabled={!demos.isReady}
      aria-pressed={demos.now?.kind === 'reach' && demos.now.region === region}
      onclick={(event) => {
        void play({ kind: 'reach', region }, event);
      }}
    >
      <code>{region ?? t.none}</code>
      <span class="track">
        <span class="bar" style:--reach={share}></span>
        {#if label}<span class="label">{label}</span>{/if}
      </span>
    </button>
  </li>
{/snippet}

<button
  class="link back"
  onclick={() => {
    onclose();
  }}
>
  {pageTexts.back}
</button>
<h1 tabindex="-1">{t.title}</h1>
{#each t.intro as text (text)}<p class="lead">{text}</p>{/each}

{#if told}
  <section class="reach">
    <h2>{t.reach}</h2>
    <p class="muted">
      {t.reachFor(told.place)}
    </p>
    <div class="demo">
      <ol class="bars">
        {#each told.bars as { name, label }, i (name)}
          {@render bar(name, (i + 1) / (told.bars.length + 1), label)}
        {/each}
        {@render bar(null, 1, '')}
      </ol>
      {@render count('reach')}
    </div>
    <p class="muted">{t.noneAbout}</p>
  </section>
{/if}

<section>
  <h2>{t.cooperationTitle}</h2>
  {#each t.cooperation as text (text)}<p>{text}</p>{/each}
  {#if told}
    {@const now = demos.now?.kind === 'trip' ? demos.now : null}
    <div class="demo">
      <p>
        {t.demo.trip(told.place, told.friend)}
      </p>
      <div class="choices">
        {@render choice(
          t.demo.scoped,
          { kind: 'trip', hasRegions: true },
          now?.hasRegions === true,
        )}
        {@render choice(
          t.demo.unscoped,
          { kind: 'trip', hasRegions: false },
          now?.hasRegions === false,
        )}
      </div>
      {@render going()}
    </div>
  {/if}
</section>
{#if told}
  {@const now = demos.now?.kind === 'limit' ? demos.now : null}
  <section>
    <h2>{t.limitTitle(told.hops)}</h2>
    <p>{t.limit(told.hops)}</p>
    <div class="demo">
      <p>{t.demo.limit}</p>
      <div class="choices">
        {@render choice(
          t.demo.limited,
          { kind: 'limit', isLimited: true },
          now?.isLimited === true,
        )}
        {@render choice(
          t.demo.unlimited,
          { kind: 'limit', isLimited: false },
          now?.isLimited === false,
        )}
      </div>
      {@render count('limit')}
    </div>
  </section>
{/if}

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
    gap: 2px;
    margin: 12px -10px 4px;
    padding: 0;
    list-style: none;
  }
  /* The whole line is pressed. */
  .bars button {
    width: 100%;
    min-height: 40px;
    padding: 0 10px;
    border-color: transparent;
    border-radius: 10px;
    text-align: left;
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
  /* Before the map is there it is a picture still. */
  .bars button:disabled {
    opacity: 1;
    cursor: default;
  }
  .demo button[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--soft);
  }
  .choices {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 8px;
  }
  .demo {
    scroll-margin-block: 8px;
  }
  /* A line each, so that nothing moves as they go up. */
  .count {
    margin-bottom: 14px;
    color: var(--muted);
    font-size: 0.875rem;
    line-height: 1.55;
  }
  .lost::before {
    content: '';
    display: inline-block;
    width: 9px;
    height: 9px;
    margin-right: 6px;
    border: 2px solid var(--collision);
    border-radius: 50%;
  }
  .count b {
    color: var(--ink);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .tasks {
    display: grid;
    gap: 8px;
  }
</style>
