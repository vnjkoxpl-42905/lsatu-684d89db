/**
 * Focuses a heading, row or section and scrolls only the pane it lives in. The native
 * scrollIntoView also moves overflow-hidden ancestors, which pushed the whole
 * teacher workspace up and left the bottom half of the screen blank.
 */
export function reveal(node: HTMLElement | null | undefined, toTop: boolean) {
  if (!node) return;
  node.focus({ preventScroll: true });
  let pane = node.parentElement;
  while (pane && !(/auto|scroll/.test(getComputedStyle(pane).overflowY) && pane.scrollHeight > pane.clientHeight)) pane = pane.parentElement;
  const scroller = pane ?? document.scrollingElement;
  if (!scroller) return;
  const isPage = scroller === document.scrollingElement;
  const top = isPage ? 0 : scroller.getBoundingClientRect().top;
  const height = isPage ? window.innerHeight : scroller.clientHeight;
  const box = node.getBoundingClientRect();
  const margin = parseFloat(getComputedStyle(node).scrollMarginTop) || 0;
  if (toTop) scroller.scrollTop += box.top - top - margin;
  else if (box.top < top + margin || box.bottom > top + height) scroller.scrollTop += box.top - top - height / 2;
}
