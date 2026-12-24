<script lang="ts">
  // No state: it is there for as long as its parent says the run goes on.
</script>

<!-- A ring turning in the accent colour while a run goes on; a still dot where motion is reduced.
     Shown for the whole run, not only while a command waits (MESH-114). -->
<i class="working" aria-hidden="true"></i>

<style>
  .working {
    display: inline-block;
    width: 12px;
    height: 12px;
    margin-right: 8px;
    border: 2px solid color-mix(in srgb, var(--accent) 25%, transparent);
    border-top-color: var(--accent);
    border-radius: 50%;
    vertical-align: -2px;
    animation: turn 0.8s linear infinite;
  }
  @keyframes turn {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .working {
      border: 0;
      background: var(--accent);
      animation: none;
      width: 8px;
      height: 8px;
      vertical-align: 0;
    }
  }
</style>
