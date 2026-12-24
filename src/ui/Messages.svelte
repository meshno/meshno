<script lang="ts">
  import { texts } from '../app/plan.svelte';
  import type { Message } from '../app/companion';
  import { remote } from '../app/remote.svelte';

  // Messages that reached the companion meanwhile, kept (UI-71, MESH-15).
  const t = texts.existing;
  /** The contact's name if known (MESH-15); a channel message names its sender in its text. */
  const sender = (message: Message): string =>
    'channel' in message
      ? t.channel(message.channel)
      : (remote.contacts.find(({ key }) => key.startsWith(message.from))?.name ?? message.from);
</script>

{#if remote.messages.length > 0}
  <details>
    <summary>{t.messages(remote.messages.length)}</summary>
    <p class="muted">{t.messagesAbout}</p>
    <ul>
      {#each remote.messages as message, i (i)}<li>
          <code>{sender(message)}</code>
          {message.text}
        </li>{/each}
    </ul>
  </details>
{/if}

<style>
  summary {
    min-height: 44px;
    padding: 10px 0;
    color: var(--accent);
    font-size: 0.875rem;
    cursor: pointer;
  }
  code {
    font-family: 'IBM Plex Mono', ui-monospace, monospace;
    font-size: 0.8125rem;
  }
</style>
