// 選角面板：四欄方格＋職業篩選；放不下時上下捲，選到的角色會自動捲到看得見的位置
export function createRoster(box, onFilter) {
  const grid = box.querySelector('.roster'), cells = [...grid.children], tabs = [...box.querySelectorAll('.rf input')];
  let shown = '';
  const reveal = (id, smooth = true) => {
    const l = cells.find((q) => q.dataset.char === id); if (!l || l.hidden || !grid.clientHeight) return;
    const top = l.offsetTop, end = top + l.offsetHeight;
    if (top >= grid.scrollTop + 2 && end <= grid.scrollTop + grid.clientHeight - 2) return;
    grid.scrollTo({ top: top + l.offsetHeight / 2 - grid.clientHeight / 2, behavior: smooth ? 'smooth' : 'instant' });
  };
  const filter = (role) => {
    for (const l of cells) l.hidden = role !== 'all' && l.dataset.role !== role;
    for (const r of tabs) r.checked = r.value === role;
    grid.scrollTop = 0; reveal(shown, false);
  };
  for (const r of tabs) r.addEventListener('change', (e) => { e.stopPropagation(); filter(r.value); onFilter?.(); });
  new ResizeObserver(() => reveal(shown, false)).observe(grid);
  return {
    show(id) {
      if (id === shown) return;
      shown = id;
      if (cells.find((q) => q.dataset.char === id)?.hidden) filter('all');      // 選到篩選以外的角色（換邊、線上同步）：回到全部
      reveal(id);
    },
    // 目前篩選下，從 id 往前或往後走一格；row 為真時上下走一列
    step(id, d, row) {
      const list = cells.filter((l) => !l.hidden).map((l) => l.dataset.char), i = list.indexOf(id);
      if (i < 0) return list[d > 0 ? 0 : list.length - 1];
      const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length, n = i + (row ? d * cols : d);
      return row ? list[n] ?? id : list[(n + list.length) % list.length];
    },
  };
}
