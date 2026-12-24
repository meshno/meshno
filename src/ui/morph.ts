// The card moves from one height to the next instead of jumping (UI-15), as the earlier site's did
// (`src/lib/ui/morph.ts` there). On a phone it does so where the sheet is as high as its content;
// where the sheet has a height of its own, that moves by its own transition (`App.svelte`).

const MS = 380;
/** What a transition changes that moves the card's height. */
const SIZE = /height|grid-template|padding|margin|gap/;

/** Animates the card's height when what is in it changes size. Returns how to stop. */
export function morph(card: HTMLElement): () => void {
  const isStill = matchMedia('(prefers-reduced-motion: reduce)');
  let shown = card.getBoundingClientRect().height;
  let run: Animation | null = null;
  const ease = getComputedStyle(card).getPropertyValue('--ease').trim() || 'ease';

  const animate = (from: number, to: number): void => {
    run?.cancel();
    // max-height is let go while it moves: a shorter card would otherwise be cut at once.
    const mine = card.animate(
      [
        { height: `${String(from)}px`, maxHeight: 'none' },
        { height: `${String(to)}px`, maxHeight: 'none' },
      ],
      { duration: MS, easing: ease },
    );
    run = mine;
    mine.onfinish = () => {
      if (run !== mine) return;
      run = null;
      // What changed again while it moved: on from where it ended.
      const now = card.getBoundingClientRect().height;
      shown = now;
      if (Math.abs(now - to) > 1) animate(to, now);
    };
  };

  // After layout and before paint, so the new height is never shown first.
  const observer = new ResizeObserver(() => {
    if (run) return;
    const now = card.getBoundingClientRect().height;
    const was = shown;
    shown = now;
    if (isStill.matches || Math.abs(now - was) <= 1) return;
    // A finger, or a transition of the sheet or of a part of it that changes its size (the start's
    // fold), is moving it.
    const isMoved =
      card.classList.contains('dragged') ||
      card
        .getAnimations({ subtree: true })
        .some((one) => one instanceof CSSTransition && SIZE.test(one.transitionProperty));
    if (!isMoved) animate(was, now);
  });
  observer.observe(card);
  return () => {
    observer.disconnect();
    run?.cancel();
  };
}
