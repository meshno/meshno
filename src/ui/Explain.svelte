<script lang="ts">
  // `View this first` (CHAN-48, UI-64): five steps, each with the MeshCore app's screens played in turn.
  import { fade, fly } from 'svelte/transition';
  import { tick } from 'svelte';
  import { texts } from '../app/plan.svelte';
  import type { Story } from '../domain/first';
  import AppScreen from './AppScreen.svelte';
  import { lengthOf, sceneAt, scenesOf, type Radio } from './scenes';

  interface Props {
    story: Story;
    radio: Radio;
    /** The channel's key and code, and what its region covers. */
    channel: { key: string; code: { size: number; path: string }; title: string } | null;
    /** Where to ask for help in the country: its community's links (CTRY-08). */
    help: { country: string; links: { label: string; url: string }[] };
    /** Shown; it is set false when the dialog closes. */
    open: boolean;
    onwithout: () => void;
    onclose: () => void;
  }

  let { story, radio, channel, help, open = $bindable(), onwithout, onclose }: Props = $props();
  const t = texts.channels.explain;
  const close = texts.channels.close;

  let dialog = $state<HTMLDialogElement>();
  let heading = $state<HTMLElement>();
  let figure = $state<HTMLElement>();
  let step = $state(0);
  /** Time into the step, in ms. */
  let at = $state(0);
  let isPlaying = $state(false);
  const isStill =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  $effect(() => {
    if (open && dialog && !dialog.open) show(dialog);
  });

  function show(shown: HTMLDialogElement): void {
    step = 0;
    at = 0;
    // With reduced motion asked for nothing plays (UI-15).
    isPlaying = !isStill;
    shown.showModal();
    void tick().then(() => heading?.focus());
  }

  const steps = $derived(scenesOf(story));
  const total = $derived(lengthOf(steps[step] ?? []));
  const now = $derived(sceneAt(steps[step] ?? [], at, isStill));
  /** Each time round a step comes in from nothing and goes out to nothing, so its start is clear. */
  const FADE_IN = 400;
  const FADE_OUT = 500;
  const shown = $derived(
    isStill ? 1 : Math.max(0, Math.min(1, at / FADE_IN, (total - at) / FADE_OUT)),
  );

  $effect(() => {
    if (!isPlaying) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function advance(time) {
      at += time - last;
      last = time;
      // A step plays again until the user moves on (UI-64).
      if (at >= total) at = 0;
      frame = requestAnimationFrame(advance);
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  });

  /** A step pressed, or the next, plays from its start (UI-64). */
  function choose(index: number): void {
    step = index;
    at = 0;
    isPlaying = !isStill;
    // On a phone the drawing is above the steps: it comes back into view.
    figure?.scrollIntoView({ block: 'nearest', behavior: isStill ? 'instant' : 'smooth' });
  }

  function toggle(): void {
    isPlaying = !isPlaying;
  }

  const home = $derived(story.home);
  const ch = $derived(story.channel);
</script>

{#snippet mark(region: string)}<code>{region}</code>{/snippet}

<dialog
  bind:this={dialog}
  aria-labelledby="explain-title"
  onclose={() => {
    isPlaying = false;
    open = false;
    onclose();
  }}
  onclick={({ target, clientX: x, clientY: y }) => {
    // The backdrop, not the dialog's own padding (UI-09).
    if (target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (x < left || x > right || y < top || y > bottom) dialog.close();
  }}
>
  <div class="band">
    <h2 id="explain-title" tabindex="-1" bind:this={heading}>{t.title}</h2>
    <p>{t.about}</p>
    <button class="close" aria-label={close} onclick={() => dialog?.close()}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
    </button>
  </div>

  <div class="body">
    <ol class="steps">
      {#each steps.keys() as index (index)}
        <li>
          <button
            aria-current={step === index ? 'step' : undefined}
            onclick={() => {
              choose(index);
            }}
          >
            <span class="number" aria-hidden="true">{index + 1}</span>
            <span>
              {#if index === 0}
                <b>{t.radio[0]}</b><small>{t.radio[1](radio.name)}</small>
              {:else if index === 1}
                <b>{t.check[0]}</b><small>{t.check[1]}</small>
              {:else if index === 2 && home}
                <b>{t.make[0]} {@render mark(home)} {t.make[1]}</b>
                <small>{t.makeAbout[0]} {@render mark(home)} {t.makeAbout[1]}</small>
              {:else if index === 2}
                <b>{t.leave[0]}</b><small>{t.leave[1]}</small>
              {:else if index === 3}
                <b>{t.add[0]}</b><small>{t.add[1]}</small>
              {:else}
                <b class="warn">{t.back[0]}</b><small>{t.back[1]}</small>
              {/if}
            </span>
          </button>
        </li>
      {/each}
    </ol>
    <div class="player">
      {#if !isStill}
        <button class="play" aria-label={isPlaying ? t.pause : t.play} onclick={toggle}>
          {#if isPlaying}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" /></svg>
          {:else}
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path class="fill" d="M8 5l11 7-11 7z" />
            </svg>
          {/if}
        </button>
        <span class="bar">
          <span style:transform={`scaleX(${String(Math.min(1, at / total))})`}></span>
        </span>
      {/if}
      {#if step < steps.length - 1}
        <button
          class="next"
          onclick={() => {
            choose(step + 1);
          }}
        >
          {t.next} <span aria-hidden="true">›</span>
        </button>
      {/if}
    </div>

    <figure bind:this={figure}>
      <div class="stage">
        <div class="phone" role="img" aria-label={t.phone} style:opacity={shown}>
          {#key `${String(step)} ${String(now.screen)}`}
            <div
              class="slide"
              in:fly={{ x: isStill ? 0 : 36, duration: isStill ? 0 : 300, opacity: 0 }}
              out:fade={{ duration: isStill ? 0 : 180 }}
              aria-hidden="true"
            >
              <AppScreen
                scene={now.scene}
                at={now.at}
                found={story.found}
                channel={ch && channel
                  ? { name: ch.name, key: channel.key, code: channel.code }
                  : null}
                {radio}
              />
            </div>
          {/key}
        </div>
      </div>
      <figcaption>
        {#if step === 0}
          {t.radioSays(radio)}
        {:else if step === 1 && home}
          {t.checkSays[0]} {@render mark(home)} {t.checkSays[1]}
        {:else if step === 1}
          {t.checkNone}
        {:else if step === 2 && home}
          {t.makeSays[0]} {@render mark(home)}{t.makeSays[1]} {@render mark(home)}{t.makeSays[2]}
        {:else if step === 2}
          {t.leaveSays}
        {:else if step === 3 && ch && channel}
          {@const says = t.addSays(channel.title)}
          {says[0]} <b>#{ch.name}</b>
          {says[1]}
          {@render mark(ch.region)}{says[2]}
        {:else if step === 3}
          {t.add[1]}
        {:else}
          {t.backSays}
        {/if}
        {#if step === steps.length - 1 && help.links.length > 0}
          <div class="help">
            <p>{t.askHelp(help.country)}</p>
            <p class="links">
              {#each help.links as { label, url } (url)}
                <a class="button" href={url} target="_blank" rel="noopener">{label} ↗</a>
              {/each}
            </p>
          </div>
        {/if}
      </figcaption>
    </figure>
  </div>

  <div class="end">
    <p>
      {#if home}{t.notFound[0]} {@render mark(home)}{t.notFound[1]}{:else}{t.noneFound}{/if}
    </p>
    <button
      onclick={() => {
        onwithout();
        dialog?.close();
      }}
    >
      {texts.channels.withoutRegions}
    </button>
    <button class="filled" onclick={() => dialog?.close()}>{texts.channels.gotIt}</button>
  </div>
</dialog>

<style>
  dialog {
    width: min(920px, calc(100vw - 24px));
    max-height: calc(100dvh - 24px);
    padding: 0;
    overflow: auto;
    border: 0;
    border-radius: 18px;
    color: var(--ink);
    background: var(--paper);
    box-shadow: 0 20px 60px rgb(0 0 0 / 35%);
  }
  dialog::backdrop {
    background: rgb(8 30 36 / 35%);
  }
  .band {
    position: relative;
    padding: 14px 64px 12px 20px;
    border-left: 4px solid var(--warn);
    background: color-mix(in srgb, var(--warn) 12%, var(--paper));
  }
  .band h2 {
    margin: 0;
    color: var(--warn);
    font-size: 1rem;
    outline: none;
  }
  .band p {
    margin: 2px 0 0;
    font-size: 0.875rem;
  }
  .close {
    position: absolute;
    top: 50%;
    right: 12px;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    transform: translateY(-50%);
  }
  .close svg,
  .play svg {
    width: 18px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 2;
    stroke-linecap: round;
  }
  .play .fill {
    fill: currentcolor;
  }
  /* The steps left, the phone right; on a phone the phone above them. */
  .body {
    display: grid;
    grid-template-columns: 1fr 1.05fr;
    grid-template-areas: 'steps figure' 'player figure' '. figure';
    grid-template-rows: auto auto 1fr;
    gap: 10px 22px;
    padding: 18px 20px;
  }
  .steps {
    grid-area: steps;
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .steps button {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    width: 100%;
    min-height: 48px;
    padding: 10px 12px;
    border: 0;
    border-radius: 12px;
    color: inherit;
    background: transparent;
    text-align: left;
    font-size: 0.875rem;
    transition: background-color 0.2s var(--ease);
  }
  .steps button[aria-current] {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }
  .steps b {
    display: block;
    font-weight: 600;
  }
  .steps small {
    display: block;
    color: var(--muted);
    font-size: 0.8125rem;
  }
  .warn {
    color: var(--warn);
  }
  .number {
    flex: none;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: var(--sunk);
    font-weight: 600;
    font-size: 0.8125rem;
  }
  [aria-current] .number {
    color: var(--on-accent);
    background: var(--accent);
  }
  code {
    padding: 0 4px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    font-size: 0.92em;
  }
  .player {
    grid-area: player;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 12px;
  }
  .play {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: transparent;
  }
  .next {
    min-height: 40px;
    margin-left: auto;
    padding: 0 14px;
    white-space: nowrap;
  }
  .bar {
    flex: 1;
    height: 3px;
    overflow: hidden;
    border-radius: 2px;
    background: var(--line);
  }
  .bar span {
    display: block;
    height: 100%;
    background: var(--accent);
    transform-origin: left;
  }
  figure {
    grid-area: figure;
    margin: 0;
  }
  .stage {
    display: grid;
    place-items: center;
    padding: 18px 0;
    border-radius: 14px;
    background: var(--sunk);
  }
  .phone {
    position: relative;
    width: 200px;
    height: 400px;
    overflow: hidden;
    border: 6px solid #0b0d10;
    border-radius: 30px;
    background: #121418;
    box-shadow: 0 10px 30px rgb(0 0 0 / 25%);
  }
  .slide {
    position: absolute;
    inset: 0;
  }
  figcaption {
    min-height: 4.2em;
    margin-top: 10px;
    font-size: 0.8125rem;
  }
  .help {
    margin-top: 12px;
    padding: 10px 12px;
    border-radius: 12px;
    background: var(--sunk);
    font-size: 0.8125rem;
  }
  .help p {
    margin: 0;
  }
  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px !important;
  }
  .links a {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 10px;
    color: inherit;
    background: var(--paper);
    text-decoration: none;
  }
  .end {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    padding: 14px 20px;
    border-top: 1px solid var(--line);
  }
  .end p {
    flex: 1 1 240px;
    margin: 0;
    color: var(--muted);
    font-size: 0.8125rem;
  }
  .end button {
    flex: 0 1 auto;
    min-height: 48px;
  }
  @media (max-width: 720px) {
    dialog {
      width: 100%;
      max-width: none;
      max-height: 94dvh;
      margin: auto 0 0;
      border-radius: 22px 22px 0 0;
    }
    .body {
      grid-template-columns: 1fr;
      grid-template-areas: 'figure' 'player' 'steps';
      grid-template-rows: auto;
      padding: 14px 16px;
    }
    .stage {
      padding: 12px 0;
    }
    .phone {
      width: 170px;
      height: 340px;
    }
    .end {
      position: sticky;
      bottom: 0;
      padding-bottom: calc(14px + env(safe-area-inset-bottom));
      background: var(--paper);
    }
    .end button {
      flex: 1 1 40%;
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
