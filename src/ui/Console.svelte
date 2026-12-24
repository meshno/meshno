<script lang="ts">
  import { plan } from '../app/plan.svelte';
  import { existing } from '../text/mesh';
  import { remote } from '../app/remote.svelte';
  import { reviewing } from '../app/review.svelte';
  import { askedAbout, refusalOf, type Asked } from '../domain/console';
  import { bytesOf } from '../domain/settings';
  import Foot from './Foot.svelte';
  import History from './History.svelte';

  // Console: the history, newest last; a prompt with its bytes; quick reads; a question first
  // where MESH-143 says (UI-80, MESH-140 to MESH-146).
  const t = existing.console;
  const QUICK = ['ver', 'clock', 'get radio', 'neighbors', 'region'];

  let line = $state('');
  let asking = $state<{ line: string; about: Asked } | null>(null);
  const refusal = $derived(line === '' ? null : refusalOf(line));
  /** One at a time: off while the page itself asks it something (MESH-140). */
  const isOff = $derived(
    reviewing.isBusy ||
      reviewing.typing ||
      reviewing.reading !== null ||
      reviewing.advert === 'sending' ||
      remote.session === null,
  );

  function submit(text: string): void {
    const typed = text.trim();
    if (typed === '' || refusalOf(typed) !== null || isOff) return;
    const about = askedAbout(typed);
    if (about) {
      asking = { line: typed, about };
      return;
    }
    go(typed);
  }

  function go(typed: string): void {
    asking = null;
    line = '';
    void reviewing.type(typed);
  }
  // A phone's sheet is raised for it: the log and the prompt need the room (UI-80).
  $effect(() => {
    plan.isTall = true;
    return () => {
      plan.isTall = false;
    };
  });
</script>

{#if reviewing.isBusy}<p class="muted">{t.busy}</p>{/if}
<form
  onsubmit={(event) => {
    event.preventDefault();
    submit(line);
  }}
>
  <label for="console-line" class="said">{t.label}</label>
  <div class="terminal">
    <History log={remote.log} joined />
    <div class="prompt">
      <span class="mark" aria-hidden="true">›</span>
      <input
        id="console-line"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        bind:value={line}
        aria-describedby="console-bytes"
      />
      <button class="send" disabled={isOff || refusal !== null || line.trim() === ''}>
        {t.send}
      </button>
    </div>
  </div>
  <small id="console-bytes" class="muted">{t.bytes(bytesOf(line))}</small>
  {#if refusal}<p class="warn" role="status">{t.refused[refusal]}</p>{/if}
  <p class="muted">{t.once}</p>
</form>
{#if asking}
  <div class="ask" role="alertdialog" aria-labelledby="console-ask">
    <p id="console-ask">
      <code>{asking.about === 'password' ? 'password ••••••' : asking.line}</code>: {t.asked[
        asking.about
      ]}
    </p>
    <div>
      <button onclick={() => (asking = null)}>{t.cancel}</button>
      <button
        class="filled"
        onclick={() => {
          if (asking) go(asking.line);
        }}
      >
        {t.sendIt}
      </button>
    </div>
  </div>
{/if}
<p class="label">{t.quick}</p>
<div class="quick">
  {#each QUICK as command (command)}
    <button
      disabled={isOff}
      onclick={() => {
        submit(command);
      }}
    >
      <code>{command}</code>
    </button>
  {/each}
</div>
<Foot back={existing.backToList} onback={() => void remote.backToList()} />

<style>
  form {
    display: grid;
    gap: 4px;
  }
  /* The log and the prompt are one terminal: one box, one background (UI-80). */
  /* On a phone the terminal stays above the foot while the page scrolls, its log bounded and
     scrolled to its end (UI-80). */
  @media (max-width: 720px) {
    .terminal {
      position: sticky;
      bottom: 76px;
      z-index: 1;
    }
    .terminal :global(.log) {
      height: clamp(8rem, 24dvh, 12rem);
    }
  }
  .terminal {
    --term: #5eead4;
    overflow: hidden;
    margin: 0;
  }
  .prompt {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 4px 8px 4px 14px;
    font-family: 'IBM Plex Mono', ui-monospace, monospace;
  }
  .mark {
    font-size: 1rem;
  }
  .prompt input {
    flex: 1;
    min-width: 0;
    min-height: 40px;
    padding: 0;
    border: 0;
    border-radius: 0;
    color: inherit;
    background: transparent;
    box-shadow: none;
    font-family: inherit;
    font-size: 1rem;
  }
  /* Focus in the terminal's own style: a green prompt and caret, and a muted green outline. */
  .prompt:focus-within .mark {
    color: var(--term);
  }
  .prompt input {
    caret-color: var(--term);
  }
  .prompt input:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--term) 70%, transparent);
    outline-offset: 2px;
    border-radius: 4px;
    box-shadow: none;
  }
  .send {
    min-height: 36px;
    padding: 0 12px;
    border: 1px solid color-mix(in srgb, var(--on-block) 45%, transparent);
    color: var(--on-block);
    background: transparent;
    font-size: 0.875rem;
    font-weight: 400;
  }
  .ask {
    margin: 10px 0;
    padding: 12px;
    border-radius: 12px;
    background: var(--sunk);
  }
  .ask div {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
  .label {
    margin: 14px 0 6px;
    font-size: 0.875rem;
  }
  .quick {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  code {
    font-family: 'IBM Plex Mono', ui-monospace, monospace;
  }
</style>
