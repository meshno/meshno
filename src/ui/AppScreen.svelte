<script lang="ts">
  // One screen of the MeshCore app, in its dark look, as screenshots show it (UI-64).
  import { texts } from '../app/plan.svelte';
  import { ICONS, type Icon, type IconName } from './icons';
  import type { Radio, Scene } from './scenes';

  interface Props {
    scene: Scene;
    /** Time into the scene, in ms. */
    at: number;
    found: string[];
    channel: { name: string; key: string; code: { size: number; path: string } } | null;
    radio: Radio;
  }

  const { scene, at, found, channel, radio }: Props = $props();
  const a = texts.channels.app;
  /** The press shows for the last 0.7 s of its scene. */
  const TAP = 700;

  const pressed = $derived(
    scene.tap !== undefined && (scene.isLit || at > scene.ms - TAP) ? scene.tap : null,
  );
  const shown = $derived(
    scene.grows
      ? Math.min(found.length, Math.floor((at / scene.ms) * (found.length + 1)))
      : found.length,
  );
  /** A picker offers what was found, and the channel's region if it was not. */
  const choices = $derived(
    scene.value && !found.includes(scene.value) ? [...found, scene.value] : found,
  );
  const isOn = (target: string): boolean => pressed === target;
  const iconOf = (name: IconName): Icon => ICONS[name];
  /** Public alone, and the channel once step 3 has added it: where a scene names its region. */
  const listed = $derived(channel && scene.value !== undefined ? [channel.name] : []);
</script>

{#snippet icon(name: IconName, isPressed = false, isDim = false)}
  {@const { d, fill } = iconOf(name)}
  <svg class="icon" class:fill class:tap={isPressed} class:dim={isDim} viewBox="0 0 24 24">
    <path {d} fill-rule="evenodd" />
  </svg>
{/snippet}
{#snippet back()}{@render icon('chevronLeft')}{/snippet}
{#snippet cross(target: string)}{@render icon('close', target !== '' && isOn(target))}{/snippet}
{#snippet dots(isRow: boolean)}{@render icon('more', !isRow && isOn('dots'), isRow)}{/snippet}
{#snippet info(text: string)}
  <p class="info"><span class="i">i</span>{text}</p>
{/snippet}
{#snippet chevron()}<span class="chev">{@render icon('triangle')}</span>{/snippet}
{#snippet tile(name: IconName)}<span class="tile">{@render icon(name)}</span>{/snippet}
{#snippet lead(name: IconName)}<span class="lead">{@render icon(name)}</span>{/snippet}

<div class="screen">
  <div class="status"><span>12:54</span><span class="bars"></span></div>

  {#if scene.screen === 'home'}
    <header class="tall">
      <h3 class="left">{a.meshcore}<small class="bright">▮ 73%</small></h3>
      {@render icon('broadcast')}
      {@render icon('gear', isOn('settings'))}
      {@render dots(false)}
    </header>
    <p class="search">
      {@render icon('search')}<span class="grow">
        {a.searchChannels(listed.length + 1)}
      </span>{@render icon('filter')}
    </p>
    <ul class="chats">
      {#each [a.public, ...listed.map((name) => `#${name}`)] as name (name)}
        <li class:tap={isOn(`open ${name.slice(1)}`)}>
          <span class="avatar">{@render icon(name === a.public ? 'broadcast' : 'hash')}</span>
          <span class="grow">
            <b>{name}</b><small>
              {a.noneReceived}{#if channel && name === `#${channel.name}` && scene.value}
                · ↳ {scene.value}{/if}
            </small>
          </span>
          {@render dots(true)}
        </li>
      {/each}
    </ul>
    <nav class="tabs">
      {#each a.tabs as tab, i (tab)}
        <span class:here={i === 2}>
          {@render icon((['chat', 'person', 'hash', 'map'] as const)[i] ?? 'chat')}{tab}
        </span>
      {/each}
    </nav>
    {#if scene.menu}
      <div class="menu wide">
        {#each a.homeMenu as item (item)}
          <p class:tap={isOn(item.toLowerCase())}>{item}</p>
        {/each}
      </div>
    {/if}
  {:else if scene.screen === 'tools'}
    <header>
      {@render back()}
      <h3>{a.tools}</h3>
      <span class="icon"></span>
    </header>
    <div class="cards">
      {#each a.toolList as [title, about], i (title)}
        <p class="card lined" class:tap={title === a.discover && isOn('discover')}>
          {@render lead(
            (['trace', 'map', 'antenna', 'eye', 'broadcast', 'radar', 'turn', 'wave'] as const)[
              i
            ] ?? 'trace',
          )}
          <span><b>{title}</b><small>{about}</small></span>{@render chevron()}
        </p>
      {/each}
    </div>
  {:else if scene.screen === 'empty'}
    <header>
      {@render back()}
      <h3>{a.discover}</h3>
      <span class="icon"></span>
    </header>
    <div class="empty">
      {@render tile('radar')}
      <b>{a.none}</b>
      <small>{a.noneAbout}</small>
      <span class="pill" class:tap={isOn('button')}>{a.discover}</span>
    </div>
  {:else if scene.screen === 'discovering'}
    <header>
      {@render back()}
      <h3>{a.discover}</h3>
      <span class="icon"></span>
    </header>
    <p class="blue"><span class="spin"></span>{a.discovered(0)}</p>
    <div class="empty">
      {@render tile('radar')}
      <b>{a.discovering}</b>
      <small>{a.discoveringAbout}</small>
    </div>
  {:else if scene.screen === 'list'}
    <header>
      {@render back()}
      <h3>{a.discover}</h3>
      {@render icon('trash')}
    </header>
    <p class="blue">
      {#if scene.grows}<span class="spin"></span>{:else}<span class="i">i</span>{/if}
      {a.discovered(shown)}
    </p>
    <ul class="rows">
      {#each found.slice(0, shown) as region (region)}
        <li class="arrive">
          <span class="grow">{region}</span>
          {#if region === scene.value}
            <span class="added">{@render icon('check', false, true)}</span>
          {:else}
            <span class="add" class:tap={isOn(`add ${region}`)}>{a.add}</span>
          {/if}
        </li>
      {/each}
    </ul>
    {#if scene.toast}<p class="toast"><b>{a.success}</b>{a.regionAdded}</p>{/if}
  {:else if scene.screen === 'settings'}
    <header>
      {@render back()}
      <h3>{a.settings}</h3>
      {@render icon('check', isOn('save'))}
    </header>
    <div class="page">
      <!-- The companion's own name, key and position are not shown: bars stand for them. -->
      <div
        class="scroll"
        class:at-radio={scene.scroll === 'radio'}
        class:at-network={scene.scroll === 'network'}
      >
        <span class="me"></span>
        <p class="section">{a.publicInfo}{@render dots(true)}</p>
        <p class="field"><small>{a.myName}</small><span class="blank"></span></p>
        <p class="field"><small>{a.publicKey}</small><span class="blank long"></span></p>
        <p class="field"><small>{a.position}</small><span class="blank"></span></p>
        <p class="section">{a.radio}<span class="outline">{a.preset}</span></p>
        <p class="field" class:tap={isOn('preset')}><small>{a.selected}</small>{radio.name}</p>
        <p class="field" class:tap={isOn('frequency')}>
          <small>{a.frequency}</small>{radio.frequency}
        </p>
        <p class="field" class:tap={isOn('bandwidth')}>
          <small>{a.bandwidth}</small>{radio.bandwidth} kHz
        </p>
        <p class="field" class:tap={isOn('spreading')}>
          <small>{a.spreading}</small>{radio.spreadingFactor}
        </p>
        <p class="field" class:tap={isOn('coding')}><small>{a.coding}</small>{radio.codingRate}</p>
        <p class="field"><small>{a.power}</small>{radio.txPower}</p>
        <p class="section">{a.network}</p>
        <p class="field"><small>{a.pathHash}</small>{a.hashSize(radio.pathHashMode + 1)}</p>
        <p class="field" class:tap={isOn('scope')}>
          <small>{a.scope}</small>{scene.value ?? ''}
          {#if scene.value}<span class="x">{@render cross('clear')}</span>{/if}
        </p>
        <p class="section">{a.other}</p>
        <p class="card flat lined">
          {@render lead('key')}<span>{a.identity}</span>{@render chevron()}
        </p>
      </div>
    </div>
  {:else if scene.screen === 'select'}
    <header>
      {@render cross('')}
      <h3 class="left">{a.select}</h3>
      {@render icon('plus')}
      {@render dots(false)}
    </header>
    {@render info(a.forward)}
    <p class="search">{@render icon('search')}{a.search}</p>
    <ul class="rows">
      {#each choices as region (region)}
        <li class:tap={isOn(`row ${region}`)}>
          <span class="radio" class:on={scene.value === region}></span>
          <span class="grow">{region}</span>
          {@render dots(true)}
        </li>
      {/each}
    </ul>
    {#if scene.menu}
      <div class="menu">
        <p class:tap={isOn('clear scope')}>{a.selectMenu[0]}</p>
        <p>{a.selectMenu[1]}</p>
      </div>
    {/if}
  {:else if scene.screen === 'add'}
    <header>
      {@render back()}
      <h3>{a.addChannel}</h3>
      <span class="icon"></span>
    </header>
    <div class="cards">
      <p class="card note lined">{@render lead('info')}<small>{a.addAbout}</small></p>
      {#each a.addList as [title, about], i (title)}
        <p class="card lined" class:tap={i === 4 && isOn('scan')}>
          {@render lead((['plus', 'lock', 'globe', 'hash', 'camera'] as const)[i] ?? 'plus')}
          <span>
            <b>{title}</b>{#if about}<small>{about}</small>{/if}
          </span>{@render chevron()}
        </p>
      {/each}
    </div>
  {:else if scene.screen === 'scan' && channel}
    <div class="camera">
      <span class="frame">
        <svg viewBox={`0 0 ${String(channel.code.size)} ${String(channel.code.size)}`}>
          <rect width={channel.code.size} height={channel.code.size} /><path
            d={channel.code.path}
          />
        </svg>
        <span class="line"></span>
      </span>
    </div>
  {:else if scene.screen === 'create' && channel}
    <header>
      {@render back()}
      <h3>{a.create}</h3>
      <span class="icon"></span>
    </header>
    <div class="form">
      <span class="plus">{@render icon('plus')}</span>
      <b class="center">{a.existing}</b>
      <small class="center">{a.existingAbout}</small>
      <p class="field"><small>{a.name}</small>#{channel.name}</p>
      <p class="field"><small>{a.key}</small><span class="wrap">{channel.key}</span></p>
      <p class="field">
        <small>{a.regionScope}</small>{scene.value ?? ''}
        {#if scene.value}<span class="x">{@render cross('')}</span>{/if}
      </p>
      <span class="pill wide" class:tap={isOn('submit')}>{a.addChannel}</span>
    </div>
  {:else if scene.screen === 'channel' && channel}
    <header class="tall">
      {@render icon('arrowBack')}
      <span class="avatar small">{@render icon('hash')}</span>
      <h3 class="left">
        #{channel.name}{#if scene.value}<small class="bright">↳ {a.region(scene.value)}</small>{/if}
      </h3>
      {@render dots(false)}
    </header>
    {#if scene.value}{@render info(a.forward)}{/if}
    <div class="empty">
      {@render tile('message')}
      <b>{a.noMessages}</b><small>{a.sayHello}</small>
    </div>
    <p class="compose">{@render icon('plus')}<span class="grow">{a.send}</span></p>
    {#if scene.menu}
      <div class="menu">
        {#each a.channelMenu as item (item)}
          <p class:tap={item === a.channelMenu[3] && isOn('set scope')}>
            {item}{#if item === a.channelMenu[2]}<small>{a.allMessages}</small>{/if}
          </p>
        {/each}
      </div>
    {/if}
    {#if scene.toast}<p class="toast"><b>{a.success}</b>{a.added}</p>{/if}
  {/if}
</div>

<style>
  /* The app's dark look, from screenshots (UI-64), in both of our themes. */
  .screen {
    --bar: #1f2937;
    --body: #121418;
    --row: #1c1f24;
    --field: #2c2e33;
    --text: #e7e9ec;
    --dim: #a3a8ae;
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    color: var(--text);
    background: var(--body);
    font-size: 9px;
    line-height: 1.3;
  }
  p {
    margin: 0;
  }
  b {
    font-weight: 500;
  }
  small {
    display: block;
    color: var(--dim);
    font-size: 7.5px;
  }
  .status {
    display: flex;
    justify-content: space-between;
    padding: 8px 18px 2px;
    background: var(--bar);
    font-size: 8px;
    font-weight: 600;
  }
  .bars {
    width: 26px;
    height: 7px;
    border-radius: 2px;
    background: linear-gradient(90deg, var(--text) 60%, transparent 60%);
    opacity: 0.8;
  }
  header {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 34px;
    padding: 0 8px;
    background: var(--bar);
  }
  header.tall {
    min-height: 40px;
  }
  h3 {
    flex: 1;
    margin: 0;
    font-weight: 400;
    font-size: 12px;
    text-align: center;
  }
  h3.left {
    text-align: left;
  }
  h3 small {
    font-size: 8px;
  }
  .page {
    flex: 1;
    overflow: hidden;
  }
  .scroll {
    transition: transform 0.9s var(--ease);
  }
  /* Down to the radio, or to Network Settings, as a finger scrolls it. */
  .scroll.at-radio {
    transform: translateY(-96px);
  }
  .scroll.at-network {
    transform: translateY(-262px);
  }
  .me {
    display: block;
    width: 34px;
    height: 34px;
    margin: 10px auto 4px;
    border-radius: 50%;
    background: #c46f3a;
  }
  .section {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .outline {
    padding: 2px 8px;
    border: 1px solid #8a9099;
    border-radius: 99px;
    font-size: 7.5px;
  }
  .blank {
    display: block;
    width: 55%;
    height: 7px;
    margin: 2px 0 1px;
    border-radius: 3px;
    background: #4a4e55;
  }
  .blank.long {
    width: 85%;
  }
  .card.flat {
    margin: 0 5px;
  }
  .bright {
    color: var(--text);
  }
  .icon {
    position: relative;
    flex: none;
    width: 13px;
    height: 13px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .icon.fill {
    fill: currentcolor;
    stroke: none;
  }
  .dim {
    color: var(--dim);
  }
  .avatar {
    flex: none;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: #5b7383;
    font-size: 8px;
  }
  .avatar.small {
    width: 20px;
    height: 20px;
  }
  .chats {
    flex: 1;
    margin: 0;
    padding: 0;
    overflow: hidden;
    list-style: none;
  }
  .chats li {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 8px;
  }
  .tabs {
    display: flex;
    justify-content: space-around;
    padding: 6px 0 10px;
    color: var(--dim);
    background: var(--body);
    font-size: 7.5px;
  }
  .tabs .here {
    color: var(--text);
  }
  .cards {
    display: grid;
    gap: 4px;
    padding: 5px;
  }
  .card {
    position: relative;
    padding: 6px 18px 6px 9px;
    border-radius: 8px;
    background: var(--row);
  }
  .card.note {
    padding-right: 9px;
  }
  .chev {
    position: absolute;
    top: 50%;
    right: 8px;
    transform: translateY(-50%);
  }
  .empty {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding: 0 12px;
    text-align: center;
  }
  .tile {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    margin-bottom: 4px;
    border-radius: 8px;
    background: #9e9e9e;
    font-size: 14px;
  }
  .tile .icon {
    width: 18px;
    height: 18px;
    color: #fff;
  }
  .lead {
    flex: none;
    display: grid;
    place-items: center;
    width: 18px;
  }
  .lead .icon {
    width: 14px;
    height: 14px;
  }
  .card.lined {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .avatar .icon {
    width: 12px;
    height: 12px;
  }
  .tabs span {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }
  .tabs .icon {
    width: 12px;
    height: 12px;
  }
  .plus .icon {
    width: 14px;
    height: 14px;
  }
  .search,
  .compose {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .chev .icon {
    width: 11px;
    height: 11px;
  }
  .pill {
    position: relative;
    margin-top: 6px;
    padding: 6px 14px;
    border-radius: 99px;
    background: var(--bar);
  }
  .pill.wide {
    display: block;
    text-align: center;
  }
  .blue {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 5px 8px;
    background: #2196f3;
  }
  .spin {
    width: 9px;
    height: 9px;
    border: 1.5px solid #fff;
    border-right-color: transparent;
    border-radius: 50%;
  }
  .info {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 5px 8px;
    background: #5f7d8c;
    font-size: 8px;
  }
  .i {
    display: grid;
    place-items: center;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    color: #5f7d8c;
    background: #fff;
    font-weight: 600;
    font-size: 7px;
  }
  .blue .i {
    color: #2196f3;
  }
  .search {
    padding: 7px 10px;
    color: var(--dim);
    background: var(--field);
  }
  .rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .rows li {
    position: relative;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 26px;
    padding: 0 8px;
    border-bottom: 1px solid #262a30;
    background: var(--row);
  }
  .grow {
    flex: 1;
    min-width: 0;
  }
  .add {
    position: relative;
    padding: 3px 10px;
    border: 1px solid #555b63;
    border-radius: 99px;
  }
  .added {
    width: 16px;
    height: 16px;
    margin-right: 10px;
    color: var(--dim);
  }
  .radio {
    flex: none;
    width: 10px;
    height: 10px;
    border: 1.5px solid var(--dim);
    border-radius: 50%;
  }
  .radio.on {
    border-color: #2196f3;
    box-shadow:
      inset 0 0 0 2px var(--row),
      inset 0 0 0 5px #2196f3;
  }
  .section {
    padding: 7px 8px 4px;
    font-size: 9.5px;
  }
  @media (prefers-reduced-motion: reduce) {
    .scroll {
      transition: none;
    }
  }
  .field {
    position: relative;
    padding: 4px 8px 5px;
    border-bottom: 1px solid #3a3d42;
    background: var(--field);
  }
  .x {
    position: absolute;
    top: 9px;
    right: 8px;
  }
  .form {
    display: grid;
    gap: 2px;
    margin: auto 0;
    padding: 0 14px;
  }
  .plus {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    margin: 0 auto 4px;
    border-radius: 50%;
    background: #5b7383;
    font-size: 14px;
  }
  .center {
    text-align: center;
  }
  .form small.center {
    margin-bottom: 6px;
  }
  .form .pill {
    margin-top: 8px;
  }
  .wrap {
    overflow-wrap: anywhere;
  }
  .compose {
    margin: 0 6px 10px;
    padding: 7px 12px;
    border-radius: 99px;
    color: var(--dim);
    background: var(--field);
  }
  .menu {
    position: absolute;
    top: 30px;
    right: 6px;
    z-index: 1;
    min-width: 52%;
    padding: 3px 0;
    border-radius: 8px;
    background: #23262b;
    box-shadow: 0 6px 18px rgb(0 0 0 / 50%);
  }
  .menu.wide {
    min-width: 58%;
  }
  .menu p {
    position: relative;
    padding: 6px 10px;
  }
  .toast {
    position: absolute;
    right: 5px;
    bottom: 10px;
    left: 5px;
    padding: 7px 10px;
    border-radius: 8px;
    background: #4caf50;
  }
  .toast b {
    display: block;
  }
  .camera {
    flex: 1;
    display: grid;
    place-items: center;
    background: radial-gradient(circle at 50% 45%, #3a3f46, #0c0d0f 75%);
  }
  .frame {
    position: relative;
    width: 62%;
    padding: 6px;
    border-radius: 6px;
    background: #fff;
    box-shadow: 0 0 0 3px rgb(255 255 255 / 25%);
  }
  .frame svg {
    display: block;
  }
  .frame rect {
    fill: #fff;
  }
  .frame path {
    fill: #10151b;
  }
  .line {
    position: absolute;
    top: 10%;
    right: 0;
    left: 0;
    height: 2px;
    background: #2196f3;
    box-shadow: 0 0 6px #2196f3;
  }
  /* A press: what is pressed lights up. */
  .tap::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: rgb(255 255 255 / 18%);
    box-shadow: 0 0 0 2px rgb(255 255 255 / 55%);
  }
  .icon.tap {
    border-radius: 50%;
    background: rgb(255 255 255 / 25%);
    box-shadow: 0 0 0 4px rgb(255 255 255 / 25%);
  }
  @media (prefers-reduced-motion: no-preference) {
    .tap::after,
    .icon.tap {
      animation: press 0.6s var(--ease) both;
    }
    .arrive {
      animation: arrive 0.3s var(--ease) both;
    }
    .line {
      animation: scan 1.4s var(--ease) infinite alternate;
    }
    .spin {
      animation: spin 0.8s linear infinite;
    }
  }
  @keyframes press {
    from {
      opacity: 0;
      transform: scale(0.96);
    }
  }
  @keyframes arrive {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }
  @keyframes scan {
    to {
      top: 88%;
    }
  }
  @keyframes spin {
    to {
      transform: rotate(1turn);
    }
  }
</style>
