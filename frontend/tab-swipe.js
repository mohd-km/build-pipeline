const interactive = 'input, textarea, select, button, a, label, summary, audio, video, iframe, [contenteditable], [role="slider"], dialog';

export function enableTabSwipe(panel, tabs, activeTab, selectTab) {
  let start;
  const mobile = matchMedia('(max-width: 720px), (pointer: coarse)');

  panel.addEventListener('touchstart', event => {
    start = undefined;
    if (!mobile.matches || event.touches.length !== 1 || !(event.target instanceof Element)) return;
    if (event.target.closest(interactive) || document.querySelector('dialog[open]')) return;

    for (let element = event.target; element; element = element.parentElement) {
      if (element.scrollWidth > element.clientWidth &&
          /^(auto|scroll)$/.test(getComputedStyle(element).overflowX)) return;
      if (element === panel) break;
    }

    const { identifier, clientX, clientY } = event.touches[0];
    if (clientX < 24 || clientX > window.innerWidth - 24) return;
    start = { identifier, clientX, clientY, time: performance.now(), target: event.target };
  }, { passive: true });

  panel.addEventListener('touchcancel', () => { start = undefined; }, { passive: true });
  panel.addEventListener('touchend', event => {
    const gesture = start;
    start = undefined;
    if (!gesture?.target.isConnected || event.touches.length || event.changedTouches.length !== 1 ||
        window.getSelection()?.type === 'Range') return;

    const touch = event.changedTouches[0];
    const distance = touch.clientX - gesture.clientX;
    const rise = touch.clientY - gesture.clientY;
    if (touch.identifier !== gesture.identifier || performance.now() - gesture.time > 600 ||
        Math.abs(distance) < 65 || Math.abs(distance) < 1.6 * Math.abs(rise)) return;

    const next = tabs[tabs.indexOf(activeTab()) + (distance < 0 ? 1 : -1)];
    if (next) selectTab(next);
  }, { passive: true });
}
