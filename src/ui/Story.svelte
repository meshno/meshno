<script lang="ts">
  import { texts, type Task } from '../app/plan.svelte';
  import { story, STEPS } from '../app/story.svelte';
  import { pageTexts } from '../text/pages';
  import StoryScene from './StoryScene.svelte';

  // The story of `Why regions` (UI-90): it plays by itself, with a line at a time under the map, until
  // its end. With less motion asked for it is a step at a time, with all of its lines.
  const { onclose }: { onclose: (task?: Task) => void } = $props();
  const t = pageTexts.story;
  const step = $derived(story.step);
  const said = $derived(t.steps[step]);
  const lines = $derived(said.lines(story));
  /** Where it spreads, how many have passed it on so far. */
  const isCounted = $derived(['flood', 'region', 'choose', 'gap'].includes(step));

  /** How long a line is up: to see it, and for each of its words, ms. */
  const LINE_MS = 1300;
  const WORD_MS = 290;
  const LEAST_MS = 2400;
  const TICK_MS = 100;
  /** Without a map there is nothing to wait for. */
  const NO_MAP_MS = 8000;
  const timeOf = (line: string): number =>
    Math.max(LINE_MS + WORD_MS * line.split(' ').length, LEAST_MS);

  /** Since each step began, but for pauses, ms. */
  let begun = $state.raw({ at: 0, gone: 0 });
  const gone = $derived(begun.at === story.at ? begun.gone : 0);
  let waited = $state(0);
  /** It begins when the map is there to play it. */
  const isReady = $derived(story.everywhere !== null || waited >= NO_MAP_MS);
  $effect(() => {
    if (!story.isMovie) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      // A page that was away does not catch up.
      const passed = Math.min(now - last, 3 * TICK_MS);
      last = now;
      if (story.isPaused) return;
      if (!isReady) {
        waited += passed;
        return;
      }
      begun = { at: story.at, gone: gone + passed };
      const isRead = gone >= lines.reduce((sum, line) => sum + timeOf(line), 0);
      if (isRead && (story.isShown || story.everywhere === null)) story.goTo(story.at + 1);
    }, TICK_MS);
    return () => {
      clearInterval(timer);
    };
  });

  /** The line that is up: the last stays until the map has shown its part. */
  const line = $derived.by(() => {
    let until = 0;
    return lines.find((one) => gone < (until += timeOf(one))) ?? lines.at(-1) ?? '';
  });

  /** A press anywhere but on something to press, or the space bar, holds it and lets it go on. */
  function pause(target: EventTarget | null): void {
    if (!story.isMovie || (target instanceof Element && target.closest('button, a'))) return;
    story.isPaused = !story.isPaused;
  }
</script>

<svelte:document
  onclick={({ target }: MouseEvent) => {
    pause(target);
  }}
  onkeydown={(event: KeyboardEvent) => {
    if (event.key !== ' ' || !story.isMovie) return;
    if (event.target instanceof Element && event.target.closest('button, a')) return;
    event.preventDefault();
    pause(event.target);
  }}
/>

{#snippet count()}
  <p class="count">
    <b>{story.repeated}</b>
    {t.count(story.repeated)}
    <span class="news">
      {#if step === 'region' && story.everywhere !== null}{t.elsewhere(story.everywhere)}
      {:else if story.isMended}{t.mended}
      {:else if story.reached.length > 0}{t.reached(texts.list(story.reached))}{/if}
    </span>
  </p>
{/snippet}

{#snippet reaches()}
  <p class="reaches" aria-hidden="true">
    {#each story.reaches as { region, name }, i (region)}
      <span class:on={story.choice === i}>{name}</span>
    {/each}
  </p>
{/snippet}

{#if story.isMovie}
  <div class="movie">
    <div class="scene">
      {#key step}<StoryScene {step} isMended={story.isMended} />{/key}
    </div>
    <div class="caption">
      <h1 tabindex="-1">{said.title(story)}</h1>
      {#key line}<p class="line" aria-live="polite">{isReady ? line : ''}</p>{/key}
      {#if step === 'choose'}{@render reaches()}{/if}
      {#if isCounted}{@render count()}{/if}
    </div>
  </div>
  <div class="reel">
    <ol aria-label={t.progress(story.at + 1, STEPS.length)}>
      {#each STEPS as one, i (one)}
        <li class:done={i < story.at} class:now={i === story.at}>
          <button
            aria-label={t.scene(i + 1, t.steps[one].title(story))}
            onclick={() => {
              story.goTo(i);
            }}
          ></button>
        </li>
      {/each}
    </ol>
    <button
      class="link"
      onclick={() => {
        story.goTo(STEPS.length - 1);
      }}
    >
      {t.skip}
    </button>
  </div>
  {#if story.isPaused}<p class="paused" role="status">{t.paused}</p>{/if}
{:else}
  <div class="scene">
    {#key step}<StoryScene {step} isMended={story.isMended} />{/key}
  </div>
  <h1 tabindex="-1">{said.title(story)}</h1>
  <p>{lines.join(' ')}</p>
  {#if step === 'choose'}{@render reaches()}{/if}
  {#if isCounted}{@render count()}{/if}
  {#if step === 'end'}
    {#if story.everywhere !== null && story.within !== null}
      <dl>
        <div>
          <dt>{t.without}</dt>
          <dd>{story.everywhere} <small>{t.repeaters}</small></dd>
        </div>
        <div class="own">
          <dt>{t.withRegion(story.region)}</dt>
          <dd>{story.within} <small>{t.repeaters}</small></dd>
        </div>
      </dl>
    {/if}
    <p class="asked">{t.own}</p>
    <button
      class="filled main"
      onclick={() => {
        onclose('repeater');
      }}
    >
      {texts.start.new}
    </button>
    <div class="foot">
      <button
        onclick={() => {
          story.goTo(0);
        }}
      >
        {t.watchAgain}
      </button>
      <button
        onclick={() => {
          story.isOn = false;
        }}
      >
        {t.explore}
      </button>
    </div>
  {:else}
    <div class="foot">
      <button
        disabled={story.at === 0}
        onclick={() => {
          story.goTo(story.at - 1);
        }}
      >
        {t.previous}
      </button>
      <button
        class="filled"
        onclick={() => {
          story.goTo(story.at + 1);
        }}
      >
        {t.next}
      </button>
    </div>
  {/if}
  <button
    class="link leave"
    onclick={() => {
      onclose();
    }}
  >
    {pageTexts.back}
  </button>
{/if}

<style>
  .movie {
    display: grid;
    grid-template-columns: 170px minmax(0, 1fr);
    gap: 20px;
    align-items: center;
    cursor: default;
  }
  /* As tall for a short line as for a long one, so that the map stays where it is. */
  .caption {
    align-content: center;
    min-height: 132px;
  }
  .movie h1 {
    margin: 0 0 4px;
    color: var(--muted);
    font-size: 0.875rem;
    font-weight: 600;
  }
  .line {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 500;
    line-height: 1.35;
    text-wrap: balance;
    animation: come 0.45s var(--ease) both;
  }
  @keyframes come {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
  }
  /* A phone. */
  @media (max-width: 720px) {
    .movie {
      grid-template-columns: 92px minmax(0, 1fr);
      gap: 14px;
    }
    .caption {
      min-height: 150px;
    }
    .line {
      font-size: 1.0625rem;
    }
  }
  .reel {
    display: flex;
    gap: 14px;
    align-items: center;
    margin-top: 12px;
  }
  ol {
    display: flex;
    flex: 1;
    gap: 5px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    flex: 1;
  }
  /* A thin line, with room round it to press. */
  li button {
    display: grid;
    align-items: center;
    width: 100%;
    min-height: 28px;
    padding: 0;
    border: 0;
    background: none;
  }
  li button::before {
    height: 3px;
    border-radius: 2px;
    background: var(--line);
    content: '';
  }
  li.done button::before {
    background: var(--accent);
  }
  li.now button::before {
    background: linear-gradient(90deg, var(--accent) 50%, var(--line) 50%);
  }
  .reel .link {
    font-size: 0.8125rem;
    text-decoration: none;
  }
  .paused {
    margin: 0;
    color: var(--muted);
    font-size: 0.8125rem;
    text-align: center;
  }
  .scene {
    margin-bottom: 14px;
  }
  .movie .scene {
    margin: 0;
  }
  h1 {
    font-size: 1.375rem;
    line-height: 1.2;
    letter-spacing: -0.01em;
  }
  .reaches {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 8px 0 0;
    font-size: 0.8125rem;
  }
  .reaches span {
    padding: 3px 10px;
    border: 1px solid var(--line);
    border-radius: 14px;
    color: var(--muted);
  }
  .reaches .on {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--soft);
    font-weight: 600;
  }
  .count {
    margin: 6px 0 0;
    color: var(--muted);
    font-size: 0.875rem;
  }
  .count b {
    color: var(--accent);
    font-size: 1.5rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .news {
    color: var(--ink);
  }
  dl {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin: 0 0 12px;
  }
  dl div {
    padding: 10px 12px;
    border-radius: 12px;
    background: var(--sunk);
  }
  dt {
    color: var(--muted);
    font-size: 0.8125rem;
  }
  dd {
    margin: 0;
    font-size: 1.5rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  dd small {
    color: var(--muted);
    font-size: 0.8125rem;
    font-weight: 400;
  }
  .own dd {
    color: var(--accent);
  }
  .asked {
    margin: 0 0 6px;
    font-weight: 600;
  }
  .main {
    width: 100%;
    margin-bottom: 8px;
  }
  .foot {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-top: 8px;
  }
  .leave {
    justify-self: center;
    margin-top: 10px;
    font-size: 0.8125rem;
    text-decoration: none;
  }
</style>
