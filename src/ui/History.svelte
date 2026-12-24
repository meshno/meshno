<script lang="ts">
  import type { Entry } from '../app/mesh';
  import { texts } from '../app/plan.svelte';
  import { shownCommand, shownReply } from '../app/send.svelte';
  import { meaningOf } from '../domain/console';
  import { existing } from '../text/mesh';

  // Every command to the repeater, its reply, signal and round trip; passwords as dots; a reading of the
  // neighbours as one line (MESH-141, MESH-145, TIME-56).
  const { log, joined = false }: { log: Entry[]; joined?: boolean } = $props();
  const t = texts.existing;

  /** The newest stays in view (MESH-69). */
  function toEnd(list: HTMLElement): void {
    $effect(() => {
      if (log.length === 0) return;
      const frame = requestAnimationFrame(() => {
        list.scrollTop = list.scrollHeight;
      });
      return () => {
        cancelAnimationFrame(frame);
      };
    });
  }
</script>

<ol class="log terminal" class:joined lang="en" aria-label={t.history} {@attach toEnd}>
  {#each log as { command, state, reply, snr, took, reading, isFlood }, i (i)}
    {@const isBlock = !reading && state === 'answered' && (reply ?? '').trim().includes('\n')}
    <li class={state} class:block={isBlock} aria-busy={state === 'waiting' ? 'true' : undefined}>
      <code>{shownCommand(command, false)}</code>
      {#snippet meta()}
        {#if isFlood}<small>{t.byFlood}</small>{/if}
        {#if took !== undefined}<small class="num">{t.took(took)}</small>{/if}
        {#if snr !== null}<small class="when">{t.snr(snr)}</small>{/if}
      {/snippet}
      {#if isBlock}
        <span class="meta">{@render meta()}</span>
        <!-- A reply of several lines starts at the left under its command (UI-80). -->
        <pre class="reply"><code>{shownReply(command, (reply ?? '').trim())}</code></pre>
      {:else}
        <span>
          {#if reading}
            <!-- One line for a reading: the page asked for, how often, and the end (TIME-56). -->
            {#if state !== 'waiting'}{reading.failed
                ? t.unansweredReply
                : t.held(reading.held ?? 0)} ·{/if}
            {t.pageAsked(reading.page, reading.sendings)}
          {:else if state === 'waiting'}<span class="typing" aria-hidden="true">
              <i></i><i></i><i></i>
            </span>
          {:else if state === 'sent'}{t.sentState}
          {:else if reply === null}{t.unansweredReply}
          {:else}<code>{shownReply(command, reply.trim())}</code>{/if}
          {#if state !== 'waiting'}{@render meta()}{/if}
        </span>
      {/if}
      {#if state === 'answered' && reply !== null}
        {@const meaning = meaningOf(command, reply)}
        {#if meaning}
          <p class="means">
            ↳ {meaning.kind === 'radio'
              ? existing.means.radio(meaning.mhz, meaning.khz, meaning.sf, meaning.cr)
              : existing.means.noRegions}
          </p>
        {/if}
      {/if}
    </li>
  {/each}
</ol>

<style>
  .log {
    margin: 0 0 12px;
    padding: 10px 14px;
    /* One height from the start, empty or full: the card never moves as lines come (MESH-69, UI-15). */
    height: clamp(10rem, 38dvh, 22rem);
    box-sizing: border-box;
    overflow-y: auto;
    list-style: none;
    font-size: 0.85rem;
  }
  /* Under it is the console's prompt, in the same box (UI-80). */
  .log.joined {
    margin: 0;
    border-radius: 12px 12px 0 0;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    gap: 0 10px;
    justify-content: space-between;
    padding: 2px 0;
  }
  .means {
    flex-basis: 100%;
    margin: 0;
    opacity: 0.75;
  }
  /* Three dots appearing one by one, as one types; a still `…` where motion is reduced (UI-80). */
  .typing {
    display: inline-flex;
    gap: 3px;
    align-items: center;
    height: 1em;
  }
  .typing i {
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: currentcolor;
    animation: dot 1.2s infinite;
  }
  .typing i:nth-child(2) {
    animation-delay: 0.2s;
  }
  .typing i:nth-child(3) {
    animation-delay: 0.4s;
  }
  @keyframes dot {
    0%,
    20% {
      opacity: 0.15;
    }
    50%,
    100% {
      opacity: 1;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .typing i {
      display: none;
    }
    .typing::after {
      content: '…';
    }
  }
  .block {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: baseline;
  }
  .block .reply {
    grid-column: 1 / -1;
    margin: 2px 0 0;
    opacity: 0.75;
    white-space: pre-wrap;
    font: inherit;
    text-align: left;
  }
  span {
    opacity: 0.75;
    white-space: pre-wrap;
  }
  .unanswered span {
    opacity: 1;
    font-weight: 600;
  }
  small {
    margin-left: 8px;
    opacity: 0.8;
  }
  /* The signal and the time are said together, never split (UI-80). */
  .when,
  .num {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  /* On a phone the command has its line, and the reply with its signal and time the next. */
  @media (max-width: 560px) {
    li {
      flex-direction: column;
      gap: 0;
    }
    li > span {
      display: flex;
      flex-wrap: wrap;
      gap: 0 8px;
      align-items: baseline;
      font-size: 0.75rem;
    }
    .when {
      margin-left: auto;
    }
    .block {
      display: flex;
    }
  }
  code {
    font-family: 'IBM Plex Mono', ui-monospace, monospace;
    overflow-wrap: anywhere;
  }
</style>
