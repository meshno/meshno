<script lang="ts">
  // A progress bar that moves smoothly: it eases to each step in 380 ms, and creeps slowly towards
  // the next while a command waits for its answer, never past it; no motion where it is reduced
  // (UI-15, MESH-69).
  interface Props {
    /** Settled, 0 to 1. */
    value: number;
    /** What one step is, 0 to 1, for the creep. */
    step?: number;
    /** A command waits for its answer. */
    isWaiting?: boolean;
    label: string;
  }
  const { value, step = 0, isWaiting = false, label }: Props = $props();
  // It starts at its value, and creeps only once drawn: a bar that is new shows 0, not a step on.
  let isDrawn = $state(false);
  $effect(() => {
    const frame = requestAnimationFrame(() => {
      isDrawn = true;
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  });
  const shown = $derived(
    Math.min(1, Math.max(0, value + (isWaiting && isDrawn ? step * 0.85 : 0))),
  );
</script>

<div
  class="bar"
  role="progressbar"
  aria-label={label}
  aria-valuemin="0"
  aria-valuemax="100"
  aria-valuenow={Math.round(value * 100)}
>
  <div class="fill" class:creeping={isWaiting} style:transform={`scaleX(${String(shown)})`}></div>
</div>

<style>
  .bar {
    overflow: hidden;
    width: 100%;
    height: 8px;
    margin-bottom: 8px;
    border-radius: 999px;
    background: var(--sunk);
  }
  .fill {
    height: 100%;
    border-radius: inherit;
    background: var(--accent);
    transform-origin: left;
    transition: transform 380ms var(--ease);
  }
  .fill.creeping {
    transition-duration: 6s;
  }
  @media (prefers-reduced-motion: reduce) {
    .fill,
    .fill.creeping {
      transition: none;
    }
  }
</style>
