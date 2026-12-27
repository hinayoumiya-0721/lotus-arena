// 選角畫面的角色列：放不下時左右滑動（滾輪、按住拖曳、手指滑、兩側箭頭），選到的角色會自動捲到看得見的位置
export function createRoster(box) {
  const row = box.querySelector('.roster'), arrows = [...box.querySelectorAll('.rs')];
  let shown = '', drag = null, moved = false;
  const max = () => row.scrollWidth - row.clientWidth;
  const paint = () => {
    const m = max(), l = m > 2 && row.scrollLeft > 2, r = m > 2 && row.scrollLeft < m - 2;
    row.classList.toggle('more-l', l); row.classList.toggle('more-r', r);
    arrows[0].disabled = !l; arrows[1].disabled = !r; box.classList.toggle('can-scroll', m > 2);
  };
  const reveal = (id, smooth = true) => {
    const l = row.querySelector(`[data-char="${id}"]`); if (!l || !row.clientWidth) return;
    row.scrollTo({ left: l.offsetLeft + l.offsetWidth / 2 - row.clientWidth / 2, behavior: smooth ? 'smooth' : 'instant' });
  };
  row.addEventListener('scroll', paint, { passive: true });
  row.addEventListener('wheel', (e) => { if (max() <= 2) return; e.preventDefault(); row.scrollLeft += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 32 : 1); }, { passive: false });
  arrows.forEach((b, i) => b.addEventListener('click', () => row.scrollBy({ left: (i ? 1 : -1) * row.clientWidth * 0.7, behavior: 'smooth' })));
  // 滑鼠按住拖曳；手指用瀏覽器原生的滑動
  row.addEventListener('pointerdown', (e) => { moved = false; if (e.pointerType === 'mouse' && e.button === 0 && max() > 2) drag = { x: e.clientX, from: row.scrollLeft }; });
  addEventListener('pointermove', (e) => {
    if (!drag) return; if (!(e.buttons & 1)) { drag = null; return; }
    const d = e.clientX - drag.x; if (!moved && Math.abs(d) < 6) return;
    moved = true; row.classList.add('dragging'); row.scrollLeft = drag.from - d;
  });
  const end = () => { drag = null; row.classList.remove('dragging'); };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  row.addEventListener('click', (e) => { if (moved) { moved = false; e.preventDefault(); e.stopPropagation(); } }, true);      // 拖曳放開不算選角
  row.addEventListener('dragstart', (e) => e.preventDefault());
  new ResizeObserver(() => { reveal(shown, false); paint(); }).observe(row);
  return { show(id) { if (id !== shown) { shown = id; reveal(id); } paint(); } };
}
