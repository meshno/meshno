<script lang="ts">
  import { offers } from '../app/links';
  import { plan, texts } from '../app/plan.svelte';
  import { remote } from '../app/remote.svelte';
  import History from './History.svelte';

  // UI-70, MESH-10, MESH-11.
  const t = texts.existing;
  const hasBluetooth = offers('bluetooth');
  const hasUsb = offers('usb');
  const problem = $derived(remote.problem);
</script>

<h1 class="large" tabindex="-1">{t.title}</h1>
<p>
  {t.newBoard}
  <button
    class="link inline"
    onclick={() => {
      plan.chooseTask('repeater');
    }}
  >
    {t.useNew}
  </button>{t.overUsb}
</p>
<p>{t.about}</p>
<ol class="needs">
  {#each t.needs as [what, more], i (what)}
    <li>
      <strong>{what}</strong>{more}
      {#if i === t.needs.length - 1}
        <button
          class="link inline"
          onclick={() => {
            plan.openPage('about');
          }}
        >
          {t.testedVersions}
        </button>
      {/if}
    </li>
  {/each}
</ol>

{#if remote.phase === 'connecting'}
  <p role="status">{t.connecting}</p>
  {#if remote.via === 'bluetooth'}<p class="muted">{t.pin}</p>{/if}
{:else if remote.isConnected}
  <p role="status">{t.connected(remote.name ?? t.companion)}</p>
  <div class="buttons">
    <button
      onclick={() => {
        void remote.disconnect();
      }}
    >
      {t.disconnect}
    </button>
    <button
      class="filled"
      onclick={() => {
        plan.go('pick');
      }}
    >
      {t.pick}
    </button>
  </div>
{:else}
  {#if problem?.at === 'connect'}
    <p class="warn" role="alert">{t.connectProblems[problem.why]}</p>
  {:else if problem?.at === 'link'}
    <p class="warn" role="alert">{t.lost}</p>
    {#if remote.log.length > 0}<History log={remote.log} />{/if}
  {/if}
  {#if !hasBluetooth && !hasUsb}
    <p class="warn">{t.neither}</p>
  {/if}
  <div class="buttons">
    <button
      class="filled"
      disabled={!hasBluetooth}
      onclick={() => {
        void remote.connect('bluetooth');
      }}
    >
      {problem?.at === 'link' ? t.connectAgain : t.bluetooth}
    </button>
    <button
      disabled={!hasUsb}
      onclick={() => {
        void remote.connect('usb');
      }}
    >
      {t.usb}
    </button>
  </div>
  {#if hasBluetooth !== hasUsb}
    <p class="muted small">{hasBluetooth ? t.noUsb : t.noBluetooth}</p>
  {/if}
  <p class="muted small">{t.usbNeeds}</p>
{/if}

<style>
  .inline {
    font-size: inherit;
    font-weight: inherit;
  }
  .needs li {
    margin-bottom: 8px;
  }
  .buttons {
    display: flex;
    gap: 10px;
    margin: 16px 0 8px;
  }
  .buttons button {
    flex: 1;
  }
  .small {
    font-size: 0.8125rem;
  }
</style>
