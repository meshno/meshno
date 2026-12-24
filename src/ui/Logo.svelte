<script lang="ts" module></script>

<!-- An N of four radios, the last of which is the one that is being set up. -->
<svg viewBox="0 0 32 32" aria-hidden="true">
  <path d="M8 25V7l16 18V7" />
  <circle cx="8" cy="7" r="3.2" />
  <circle cx="8" cy="25" r="3.2" />
  <circle cx="24" cy="25" r="3.2" />
  <circle class="own" cx="24" cy="7" r="3.2" />
</svg>

<style>
  svg {
    width: 30px;
    height: 30px;
    flex: none;
  }
  path {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.4;
    stroke-linejoin: round;
  }
  circle {
    fill: var(--ink);
  }
  .own {
    fill: var(--accent);
  }
</style>
