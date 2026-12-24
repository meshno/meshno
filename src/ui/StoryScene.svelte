<script lang="ts">
  import type { StoryStep } from '../app/story.svelte';

  // The small picture over each step of the story (UI-90): what the map shows, as a drawing. It says
  // nothing that the text does not.
  // `isMended`: the gap has its regions now.
  const { step, isMended = false }: { step: StoryStep; isMended?: boolean } = $props();

  interface Dot {
    x: number;
    y: number;
    /** From the sender, in dots. */
    far: number;
  }
  const [CX, CY] = [160, 62];
  /** Uneven, as a mesh is, and the same each time. */
  const DOTS: Dot[] = Array.from({ length: 13 * 5 }, (_, i) => {
    const [column, row] = [i % 13, Math.floor(i / 13)];
    const x = 16 + column * 24 + ((i * 37) % 9) - 4;
    const y = 14 + row * 24 + ((i * 53) % 9) - 4;
    return { x, y, far: Math.hypot(x - CX, y - CY) / 24 };
  });
  /** The region's edge, and who is in it. */
  const EDGE = 54;
  const isIn = ({ x, y }: Dot): boolean => Math.hypot((x - CX) / 1.25, y - CY) < EDGE - 6;
</script>

<svg viewBox="0 0 320 124" class={step} aria-hidden="true">
  {#if step === 'companion' || step === 'repeater'}
    {#each [0, 1, 2] as ring (ring)}
      <circle class="ring" cx="76" cy="74" r="58" style:--late={`${String(ring * 0.8)}s`} />
    {/each}
    <!-- The companion, paired to a phone. -->
    <rect class="phone" x="16" y="58" width="20" height="38" rx="4" />
    <rect class="screen" x="19" y="63" width="14" height="25" rx="1.5" />
    <path class="pair" d="M41 78h18" />
    <path class="mast" d="M84 66V42" />
    <rect class="phone" x="63" y="64" width="27" height="28" rx="4" />
    <rect class="screen" x="67" y="69" width="19" height="10" rx="1.5" />
    {#if step === 'companion'}
      <path class="bubble" d="M104 22h112a10 10 0 0 1 10 10v14a10 10 0 0 1-10 10h-98l-14 10z" />
      <path class="words" d="M118 34h84M118 44h52" />
    {:else}
      {#each [0, 1] as ring (ring)}
        <circle
          class="ring later"
          cx="236"
          cy="40"
          r="58"
          style:--late={`${String(ring * 0.8)}s`}
        />
      {/each}
      <path class="mast" d="M236 42 222 100M236 42l14 58M228 76h16M225 90h22" />
      <circle class="top" cx="236" cy="38" r="6" />
    {/if}
  {:else if step === 'far'}
    <path class="way" d="M34 92 82 58l40 22 46-44 44 26 40-22" />
    {#each [[82, 58], [122, 80], [168, 36], [212, 62]] as [x, y] (x)}
      <circle class="dot lit" cx={x} cy={y} r="5" style:--late="0s" />
    {/each}
    <circle class="you" cx="34" cy="92" r="8" />
    <circle class="ring" cx="268" cy="36" r="40" style:--late="0s" />
    <circle class="ring" cx="268" cy="36" r="40" style:--late="0.8s" />
    <path class="mast" d="M268 38 256 104M268 38l12 66M261 78h14M258 92h20" />
    <circle class="top" cx="268" cy="34" r="6" />
    <text x="296" y="42">?</text>
  {:else if step === 'gap'}
    <path class="way" d="M34 62h100" />
    <path class="way" class:none={!isMended} d="M134 62h152" />
    {#each [66, 100] as x (x)}<circle
        class="dot lit"
        cx={x}
        cy="62"
        r="5"
        style:--late="0s"
      />{/each}
    {#each [210, 244, 278] as x (x)}
      <circle class="dot" class:on={isMended} cx={x} cy="62" r="5" />
    {/each}
    <circle class="you" cx="34" cy="62" r="8" />
    <circle class="hole" class:on={isMended} cx="155" cy="62" r="13" />
    <path
      class="cross"
      class:on={isMended}
      d={isMended ? 'm148 62 5 5 9-10' : 'm149 56 12 12m0-12-12 12'}
    />
  {:else if step === 'choose'}
    {#each [22, 38, 56] as size, i (size)}
      <ellipse
        class="edge size"
        cx={CX}
        cy={CY}
        rx={size * 1.9}
        ry={size}
        style:--late={`${String(i * 0.6)}s`}
      />
    {/each}
    <circle class="you" cx={CX} cy={CY} r="7" />
  {:else}
    {#if step !== 'flood'}
      <ellipse class="edge" cx={CX} cy={CY} rx={EDGE * 1.25} ry={EDGE} />
    {/if}
    {#each DOTS as dot (`${String(dot.x)} ${String(dot.y)}`)}
      <circle
        class="dot"
        class:lit={step === 'flood' || isIn(dot)}
        cx={dot.x}
        cy={dot.y}
        r="4"
        style:--late={`${(dot.far * 0.28).toFixed(2)}s`}
      />
    {/each}
    <circle class="you" cx={CX} cy={CY} r="7" />
  {/if}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    border-radius: 14px;
    background: var(--sunk);
  }
  .ring {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2;
    opacity: 0;
    transform-box: fill-box;
    transform-origin: center;
    animation: spread 2.4s ease-out var(--late) infinite;
  }
  .ring.later {
    animation-delay: calc(1.2s + var(--late));
  }
  .pair {
    fill: none;
    stroke: var(--muted);
    stroke-width: 2;
    stroke-dasharray: 2 4;
    stroke-linecap: round;
  }
  .phone,
  .top,
  .you {
    fill: var(--accent);
  }
  .screen {
    fill: var(--paper);
  }
  .bubble {
    fill: var(--paper);
    stroke: var(--line);
    transform-origin: 104px 66px;
    animation: pop 0.5s cubic-bezier(0.2, 0.8, 0.2, 1) both;
  }
  .words {
    fill: none;
    stroke: var(--muted);
    stroke-width: 4;
    stroke-linecap: round;
    stroke-dasharray: 90;
    animation: write 1s 0.4s ease-out both;
  }
  .mast {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.5;
    stroke-linecap: round;
  }
  .edge {
    fill: color-mix(in srgb, var(--accent) 12%, transparent);
    stroke: var(--accent);
    stroke-width: 2;
    stroke-dasharray: 5 4;
  }
  .way {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2.5;
    stroke-dasharray: 6 6;
    animation: along 1.2s linear infinite;
  }
  .way.none {
    stroke: var(--line);
    animation: none;
  }
  .hole {
    fill: var(--paper);
    stroke: var(--muted);
    stroke-width: 2.5;
  }
  .cross {
    fill: none;
    stroke: var(--muted);
    stroke-width: 2.5;
    stroke-linecap: round;
  }
  .hole.on,
  .dot.on {
    fill: var(--accent);
    stroke: var(--accent);
  }
  .cross.on {
    stroke: var(--paper);
  }
  text {
    fill: var(--muted);
    font-size: 26px;
    font-weight: 700;
  }
  .edge.size {
    animation: size 1.8s var(--late) ease-in-out infinite;
  }
  .dot {
    fill: color-mix(in srgb, var(--muted) 45%, transparent);
  }
  .dot.lit {
    animation: light 5s var(--late) ease-out infinite;
  }
  .you {
    stroke: var(--paper);
    stroke-width: 2.5;
  }
  @keyframes spread {
    from {
      opacity: 0.8;
      transform: scale(0.15);
    }
    to {
      opacity: 0;
      transform: scale(1);
    }
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: scale(0.6);
    }
  }
  @keyframes write {
    from {
      stroke-dashoffset: 90;
    }
  }
  @keyframes along {
    to {
      stroke-dashoffset: -12;
    }
  }
  @keyframes size {
    50% {
      opacity: 0.35;
    }
  }
  @keyframes light {
    0% {
      fill: color-mix(in srgb, var(--muted) 45%, transparent);
    }
    6%,
    80% {
      fill: var(--accent);
    }
    100% {
      fill: color-mix(in srgb, var(--muted) 45%, transparent);
    }
  }
  /* As it ends, without moving. */
  @media (prefers-reduced-motion: reduce) {
    .ring,
    .bubble,
    .words,
    .way,
    .edge.size,
    .dot.lit {
      animation: none;
    }
    .ring {
      opacity: 0.35;
    }
    .dot.lit {
      fill: var(--accent);
    }
  }
</style>
