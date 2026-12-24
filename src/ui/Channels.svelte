<script lang="ts">
  import names from '../../countries/channels.json';
  import { plan, say, texts } from '../app/plan.svelte';
  import { channelsAt, keyOf, linkOf, type Offered } from '../domain/channels';
  import { describePlace, headingOf } from '../domain/names';
  import type { Region } from '../domain/regions';
  import { shapesOf } from '../map/shapes';
  import { drawingOf, HEIGHT, WIDTH } from './area';
  import Choice from './Choice.svelte';
  import Explain from './Explain.svelte';
  import { storyOf } from '../domain/first';
  import { codeOf } from './code';
  import { resolveSettings } from '../domain/settings';
  import { tick } from 'svelte';

  const t = texts.channels;
  let isExplained = $state(false);
  let open = $state.raw<Offered | null>(null);
  let dialog = $state<HTMLDialogElement>();
  let dialogName = $state<HTMLElement>();
  let firstToggle = $state<HTMLButtonElement>();

  const { place, location } = $derived(plan);
  const offered = $derived(place ? (channelsAt(place, plan.site, names, plan.limits) ?? []) : []);
  const byName = $derived(new Map(plan.regions.map((region) => [region.name, region])));
  const placeLine = $derived(
    location ? describePlace(location, location.country.file.place.describe).join(', ') : '',
  );
  const heading = $derived(
    place && location ? headingOf(place, location, plan.places, plan.site.defaults) : '',
  );
  /** The country's, not what the user changed for a repeater (CHAN-49). */
  const radio = $derived.by(() => {
    if (!location) return '';
    const { file } = location.country;
    const { frequency, bandwidth, spreadingFactor } = resolveSettings(file, plan.site.defaults);
    return t.radio(file.radio.name, frequency.value, bandwidth.value, spreadingFactor.value);
  });

  const story = $derived(
    location ? storyOf(offered, plan.regions, location, plan.site.defaults) : null,
  );
  const settings = $derived(
    location ? resolveSettings(location.country.file, plan.site.defaults) : null,
  );
  /** The channel step 3 adds, by its code with its region (CHAN-42). */
  const shownChannel = $derived.by(() => {
    const channel = story?.channel;
    if (!channel) return null;
    const key = keyOf(channel.name);
    const region = byName.get(channel.region);
    return {
      key,
      code: codeOf(linkOf(channel.name, key, channel.region, true)),
      title: region ? say(region.title) : channel.region,
    };
  });

  const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

  /** In the region's own country's words. */
  function levelOf(region: Region): string {
    const country = plan.site.countries.find(({ file }) => file.id === region.country);
    const level = country?.file.levels.find(({ id }) => id === region.level);
    return level ? capital(say(level.label)) : '';
  }

  /** What it is, and where (CHAN-09). */
  function whatItIs({ region: name, note, label, km, roam }: Offered): string {
    const region = name === null ? undefined : byName.get(name);
    if (!region) return note ? say(note) : (label ?? t.noRegion);
    const isWhole = region.level === 'always' || region.level === 'country';
    const what = note
      ? say(note)
      : (label ?? (isWhole ? t.allOf(say(region.title)) : levelOf(region)));
    const across = region.country !== location?.country.file.id ? t.across : '';
    const where = km === undefined ? '' : t.near(km);
    const isIn = !note && !isWhole && region.why.kind === 'inside' ? t.youAreIn : '';
    const line = [what, across, where, isIn].filter(Boolean).join(', ');
    return roam ? `${line}; ${say(roam)}` : line;
  }

  const linkFor = ({ name, region }: Offered, key: string): string =>
    linkOf(name, key, region, plan.channelRegions);

  function show(channel: Offered): void {
    open = channel;
    dialog?.showModal();
    // Its name, not the first control (UI-27).
    void tick().then(() => dialogName?.focus());
  }

  const drawing = $derived.by(() => {
    const region = open?.region == null ? undefined : byName.get(open.region);
    // Without its region a channel reaches as far as its hops: there is no area to draw (MAP-41).
    if (!region || !plan.channelRegions) return null;
    const shapes = shapesOf([region], plan.site, plan.limits, plan.everywhere);
    // A territory has its sea; the areas of the place's level are cut at the coast.
    const land = plan.everywhere.flatMap(({ file, zones }) =>
      (zones.get(file.place.level) ?? []).flatMap(({ area }) => area?.polygons ?? []),
    );
    return drawingOf(shapes, land, place);
  });
  const openRegion = $derived(open?.region == null ? undefined : byName.get(open.region));
  const openKey = $derived(open ? keyOf(open.name) : '');
  const openCode = $derived(open ? codeOf(linkFor(open, openKey)) : null);
</script>

<!-- Not last: the body gives its last child a margin, which would move it off the middle.
     A press outside it closes it (UI-09); Escape is the browser's. -->
<dialog
  bind:this={dialog}
  class:single={open?.region == null}
  aria-labelledby="channel-name"
  onclose={() => {
    open = null;
  }}
  onclick={({ target, clientX: x, clientY: y }) => {
    // The backdrop, not the dialog's own padding, which is the dialog too (UI-09).
    if (target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (x < left || x > right || y < top || y > bottom) dialog.close();
  }}
>
  {#if open}
    <button class="close" aria-label={t.close} onclick={() => dialog?.close()}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
    </button>
    <div class="scroll">
      <div class="card">
        {#if openCode}
          <svg
            class="big"
            viewBox={`0 0 ${String(openCode.size)} ${String(openCode.size)}`}
            role="img"
          >
            <title>{t.code(open.name)}</title>
            <rect width={openCode.size} height={openCode.size} /><path d={openCode.path} />
          </svg>
        {/if}
        <h2 class="mono title" id="channel-name" tabindex="-1" bind:this={dialogName}>
          #{open.name}
        </h2>
        <p class="muted small">
          {openRegion ? levelOf(openRegion) || say(openRegion.title) : ''}{openRegion ? ' · ' : ''}
          {open.region !== null && plan.channelRegions ? t.scoped(open.region) : t.unscoped}
        </p>
        {#if open.region !== null}
          <Choice
            label={t.scope}
            value={plan.channelRegions}
            options={[
              { value: false, label: t.skipScope },
              { value: true, label: t.includeScope },
            ]}
            onchoose={(value: boolean) => {
              plan.channelRegions = value;
            }}
          />
        {/if}
        <p class="secret"><b>{t.secret}</b><br /><span class="mono">{openKey}</span></p>
      </div>
      <div class="area">
        {#if !drawing && open.region !== null}
          <!-- The same room as the drawing, so that the dialog keeps its shape when scope changes. -->
          <p class="none" style:aspect-ratio={`${String(WIDTH)} / ${String(HEIGHT)}`}>
            {t.reachesAll}
          </p>
        {:else if drawing}
          <svg viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`} aria-hidden="true">
            <path class="land" d={drawing.land} />
            <path class="shape" d={drawing.areas} />
            <path class="outline" d={drawing.lines} />
            {#each drawing.points as [x, y], i (i)}<circle
                class="point"
                cx={x}
                cy={y}
                r="6"
              />{/each}
            {#if drawing.place}
              <circle class="place" cx={drawing.place[0]} cy={drawing.place[1]} r="6" />
            {/if}
          </svg>
        {/if}
        <p class="muted small">
          {#if openRegion && plan.channelRegions}
            {#if openRegion.why.kind !== 'near' && openRegion.country === location?.country.file.id}
              <b>{t.likely}</b> {t.likelyIn(heading)}
            {/if}
            {t.reaches(say(openRegion.title), openRegion.name)}
          {:else if open.region === null}
            {t.reachesAll}
          {/if}
        </p>
      </div>
    </div>
    <div class="end">
      <a class="button filled" href={linkFor(open, openKey)}>{t.open}</a>
      <p class="muted small">{t.noApp}</p>
    </div>
  {/if}
</dialog>

{#if placeLine}<p class="muted where">{placeLine}</p>{/if}
<h1 class="large" tabindex="-1">{t.title(heading)}</h1>
<p>{t.about}</p>
{#if radio}<p class="radio">{radio}</p>{/if}

{#if story && settings}
  <Explain
    bind:open={isExplained}
    {story}
    radio={{
      name: location?.country.file.radio.name ?? '',
      frequency: settings.frequency.value,
      bandwidth: settings.bandwidth.value,
      spreadingFactor: settings.spreadingFactor.value,
      codingRate: settings.codingRate.value,
      txPower: settings.txPower.value,
      pathHashMode: settings.pathHashMode.value,
    }}
    channel={shownChannel}
    help={{
      country: location?.country.file.names.en ?? '',
      // Where people answer: not a map.
      links: (location?.country.file.community ?? [])
        .filter(({ kind }) => ['chat', 'forum', 'guide', 'wiki'].includes(kind))
        .map(({ label, url }) => ({ label: say(label), url })),
    }}
    onwithout={() => {
      plan.channelRegions = false;
    }}
    onclose={() => {
      // It goes away: the focus goes back to what opened it.
      firstToggle?.focus();
    }}
  />
{/if}

<button
  class="quiet first"
  bind:this={firstToggle}
  aria-haspopup="dialog"
  onclick={() => {
    isExplained = true;
  }}
>
  <span class="mark" aria-hidden="true">!</span>
  <span><b>{t.first}</b> {t.firstAbout}</span>
  <span class="chevron" aria-hidden="true">›</span>
</button>

<p class="label">{t.scope}</p>
<Choice
  label={t.scope}
  value={plan.channelRegions}
  options={[
    { value: false, label: t.skip },
    { value: true, label: t.include },
  ]}
  onchoose={(value: boolean) => {
    plan.channelRegions = value;
  }}
/>
<p class="muted small">{t.scopeAbout} <b>{t.scopeSkip}</b> {t.scopeSame}</p>

<ul class="list">
  {#each offered as channel (channel.name)}
    {@const key = keyOf(channel.name)}
    {@const code = codeOf(linkFor(channel, key))}
    <li>
      <button
        class="code"
        tabindex="-1"
        aria-hidden="true"
        onclick={() => {
          show(channel);
        }}
      >
        <svg viewBox={`0 0 ${String(code.size)} ${String(code.size)}`} aria-hidden="true">
          <rect width={code.size} height={code.size} /><path d={code.path} />
        </svg>
      </button>
      <div class="about">
        <span class="mono name">#{channel.name}</span>
        <span class="muted">{whatItIs(channel)}</span>
        {#if channel.region !== null && plan.channelRegions}
          <span class="mono region">{channel.region}</span>
        {/if}
      </div>
      <div class="actions">
        <button
          class="small"
          aria-label={t.mapOf(channel.name)}
          onclick={() => {
            show(channel);
          }}
        >
          {t.map}
        </button>
        <a class="small button" href={linkFor(channel, key)} aria-label={t.openIn(channel.name)}>
          {t.open} <span aria-hidden="true">↗</span>
        </a>
      </div>
    </li>
  {/each}
</ul>
<p class="muted small">{t.stay}</p>

<p class="buttons">
  <button
    onclick={() => {
      plan.go('find');
    }}
  >
    {t.again}
  </button>
  <button
    aria-pressed={plan.isPicking}
    onclick={() => {
      plan.isPicking = !plan.isPicking;
    }}
  >
    {t.pick}
  </button>
</p>

<style>
  .large {
    margin: 6px 0 10px;
    font-size: 1.4rem;
  }
  .where {
    margin: 0;
    font-size: 0.875rem;
  }
  .radio {
    font-size: 0.875rem;
  }
  .small {
    font-size: 0.8125rem;
  }
  .label {
    margin: 16px 0 6px;
    font-weight: 600;
    font-size: 0.8125rem;
  }
  .first {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 48px;
    padding: 8px 14px;
    border: 0;
    border-left: 4px solid var(--warn);
    border-radius: 12px;
    color: var(--warn-ink);
    background: color-mix(in srgb, var(--warn) 12%, transparent);
    text-align: left;
    font-size: 0.875rem;
  }
  .first span:nth-child(2) {
    flex: 1;
  }
  .mark {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    color: var(--paper);
    background: var(--warn);
    font-weight: 600;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .buttons > * {
    flex: 1;
  }
  .list {
    list-style: none;
    margin: 16px 0;
    padding: 0;
  }
  /* The code, what it is, and its buttons, on one row, small where narrow (UI-62). */
  .list li {
    display: grid;
    grid-template-columns: 56px 1fr auto;
    align-items: start;
    gap: 6px 14px;
    padding: 10px 0;
  }
  .list li + li {
    border-top: 1px solid var(--line);
  }
  .code {
    flex: none;
    width: 56px;
    height: 56px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: #fff;
  }
  /* Dark on light in every theme (CHAN-45, UI-16). */
  svg rect {
    fill: #fff;
  }
  svg path {
    fill: #10151b;
  }
  .about {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    font-size: 0.8125rem;
    line-height: 1.35;
  }
  .name {
    font-size: 1rem;
    font-weight: 500;
  }
  .region {
    color: var(--accent);
  }
  .actions {
    display: flex;
    gap: 8px;
  }
  a.button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 40px;
    padding: 0 14px;
    border: 1px solid var(--control);
    border-radius: 10px;
    color: inherit;
    text-decoration: none;
    white-space: nowrap;
  }
  a.button.filled {
    min-height: 48px;
    border: 0;
    padding: 0 18px;
    color: var(--on-accent);
    background: var(--fill);
    font-weight: 600;
  }
  @media (max-width: 420px) {
    .list li {
      grid-template-columns: 44px 1fr auto;
      gap: 6px 10px;
    }
    .code {
      width: 44px;
      height: 44px;
    }
    .actions {
      gap: 6px;
    }
    .actions .small,
    a.button.small {
      min-height: 40px;
      padding: 0 8px;
      font-size: 0.75rem;
    }
  }
  /* Narrower still: the buttons stay on one row beside the channel, smaller (UI-62). */
  @media (max-width: 359px) {
    .list li {
      grid-template-columns: 40px 1fr auto;
      gap: 6px 6px;
    }
    .code {
      width: 40px;
      height: 40px;
    }
    .actions {
      gap: 4px;
    }
    .actions .small,
    a.button.small {
      padding: 0 5px;
      font-size: 0.6875rem;
    }
  }
  dialog {
    width: min(740px, calc(100vw - 24px));
    max-height: calc(100dvh - 24px);
    padding: 22px;
    border: 0;
    border-radius: 18px;
    color: var(--ink);
    background: var(--paper);
    box-shadow: 0 20px 60px rgb(0 0 0 / 35%);
  }
  /* The area left, the code and its button right, as the picture; in reading order the code first. */
  dialog[open] {
    display: grid;
    grid-template-columns: 1fr 1fr;
    grid-template-areas: 'area card' 'area end';
    gap: 0 22px;
  }
  .scroll {
    display: contents;
  }
  .card {
    grid-area: card;
    /* Clear of the ×. */
    padding-top: 30px;
  }
  .area {
    grid-area: area;
    align-self: center;
  }
  /* Without an area to draw, one column; a phone's sheet is one already. */
  @media (min-width: 721px) {
    dialog.single {
      width: min(400px, calc(100vw - 24px));
    }
    dialog.single[open] {
      grid-template-columns: 1fr;
      grid-template-areas: 'card' 'area' 'end';
    }
    .single .area {
      text-align: center;
    }
  }
  .end {
    grid-area: end;
    padding-top: 8px;
    text-align: center;
  }
  dialog::backdrop {
    background: rgb(8 30 36 / 35%);
  }
  /* Sea and land told apart in both themes, the region over them without hiding them. */
  .area {
    --sea: #bcd6e6;
    --land: #f3f1ea;
    --border: rgb(60 70 64 / 30%);
  }
  :global([data-theme='dark']) .area {
    --sea: #10222f;
    --land: #2c353d;
    --border: rgb(230 237 242 / 18%);
  }
  .area svg {
    display: block;
    width: 100%;
    border-radius: 12px;
    background: var(--sea);
  }
  .none {
    display: grid;
    place-items: center;
    margin: 0;
    padding: 24px;
    border-radius: 12px;
    color: var(--muted);
    background: var(--sunk);
    text-align: center;
    font-size: 0.875rem;
  }
  .area .land {
    fill: var(--land);
    stroke: var(--border);
    stroke-width: 0.6;
    stroke-linejoin: round;
  }
  .area .shape {
    fill: color-mix(in srgb, var(--accent) 24%, transparent);
  }
  .area .outline {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.5;
  }
  .area .point,
  .area .place {
    fill: var(--paper);
    stroke: var(--accent);
    stroke-width: 3;
  }
  .card {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    text-align: center;
  }
  .card p {
    margin: 4px 0;
  }
  .big {
    width: 100%;
    max-width: 280px;
    margin: 0 auto;
  }
  .title {
    margin: 8px 0 0;
    font-weight: 400;
    font-size: 1.3rem;
    outline: none;
  }
  .secret {
    text-align: left;
    font-size: 0.8125rem;
    overflow-wrap: anywhere;
  }
  .end a {
    width: 100%;
  }
  .end p {
    margin: 0;
  }
  .close {
    position: absolute;
    top: 10px;
    right: 10px;
    z-index: 1;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--sunk);
  }
  .close svg {
    width: 20px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 2;
    stroke-linecap: round;
  }
  .end .muted {
    margin-top: 6px;
  }
  /* On a phone, a sheet from the bottom: what is in it scrolls, `Open in app` stays at its foot (UI-63). */
  @media (max-width: 720px) {
    dialog {
      width: 100%;
      max-width: none;
      max-height: 92dvh;
      margin: auto 0 0;
      padding: 0;
      overflow: hidden;
      border-radius: 22px 22px 0 0;
    }
    dialog[open] {
      display: flex;
      flex-direction: column;
    }
    .scroll {
      display: block;
      flex: 1;
      min-height: 0;
      overflow: auto;
      overscroll-behavior: contain;
      padding: 18px 16px 16px;
    }
    .card {
      padding-top: 0;
    }
    .big {
      max-width: min(60vw, 220px);
    }
    .area {
      margin-top: 12px;
    }
    .end {
      flex: none;
      padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
      box-shadow: 0 -1px 0 var(--line);
    }
  }
  @media (max-width: 720px) and (prefers-reduced-motion: no-preference) {
    dialog[open] {
      animation: rise 0.3s var(--ease);
    }
  }
  @keyframes rise {
    from {
      transform: translateY(40px);
      opacity: 0;
    }
  }
</style>
