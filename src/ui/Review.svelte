<script lang="ts">
  import { existing } from '../text/mesh';
  import { remote } from '../app/remote.svelte';
  import { reviewing } from '../app/review.svelte';
  import Console from './Console.svelte';
  import Guided from './Guided.svelte';
  import Messages from './Messages.svelte';
  import RegionsTab from './RegionsTab.svelte';

  // After reading, three views as tabs; arrows move between them (UI-75).
  type Tab = 'guided' | 'regions' | 'console';
  const TABS: Tab[] = ['guided', 'regions', 'console'];
  const t = existing;
  let tab = $state<Tab>('guided');

  $effect.pre(() => {
    reviewing.follow();
  });

  function choose(next: Tab): void {
    tab = next;
    document.getElementById(`tab-${next}`)?.focus();
  }

  function onkeydown(event: KeyboardEvent): void {
    const at = TABS.indexOf(tab);
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    choose(TABS[(at + step + TABS.length) % TABS.length] ?? 'guided');
  }
</script>

<Messages />
{#if remote.read}
  <div
    class="tabs"
    role="tablist"
    tabindex="-1"
    aria-label={remote.repeater?.name ?? ''}
    {onkeydown}
  >
    {#each TABS as one (one)}
      <button
        id={`tab-${one}`}
        role="tab"
        aria-selected={tab === one}
        aria-controls={`panel-${one}`}
        tabindex={tab === one ? 0 : -1}
        onclick={() => {
          choose(one);
        }}
      >
        {t.tabs[one]}
      </button>
    {/each}
  </div>
  <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
    {#if tab === 'guided'}
      <Guided
        onregions={() => {
          choose('regions');
        }}
      />
    {:else if tab === 'regions'}
      <RegionsTab
        onguided={() => {
          choose('guided');
        }}
      />
    {:else}
      <Console />
    {/if}
  </div>
{/if}

<style>
  .tabs {
    display: flex;
    gap: 2px;
    margin: 8px 0 14px;
    padding: 3px;
    border-radius: 12px;
    background: var(--sunk);
  }
  [role='tab'] {
    flex: 1;
    min-height: 40px;
    border: 0;
    font-size: 0.875rem;
    border-radius: 10px;
    background: transparent;
    color: var(--muted);
  }
  [role='tab'][aria-selected='true'] {
    background: var(--paper);
    color: var(--ink);
    font-weight: 600;
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.12);
  }
</style>
