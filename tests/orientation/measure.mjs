// 越界检测的公共实现（大厅体检与玩法体检共用）。
//
// 判定「这个元素算不算越界」时需要区分两种情况：
//   1. 元素真的被屏幕边缘切掉了（例如座位被甩到屏幕外）—— 必须报。
//   2. 元素是装饰性插画，被自己的小卡片 overflow:hidden 裁掉 —— 不报。
// 区分办法：看它的裁切祖先是不是「没铺满视口」。`.table` 是 inset:0 铺满的，
// 所以玩法里的越界仍然会被报出来；大厅卡片 `.gtile__art` 只有 118px 宽，属于装饰裁切。

/**
 * @param {{vertical?: boolean}} options
 *   vertical=true（默认）：要求内容全部在视口内（牌桌是 fixed inset:0 的，不该滚动）
 *   vertical=false：只查横向越界（大厅这种本来就能上下滚动的页面）
 */
export const MEASURE = (options = {}) => {
  const checkVertical = options.vertical !== false;
  const W = innerWidth;
  const H = innerHeight;
  const bad = [];

  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;

    const dx = Math.max(0, -r.left, r.right - W);
    const dy = checkVertical ? Math.max(0, -r.top, r.bottom - H) : 0;
    if (dx <= 1 && dy <= 1) continue;

    // 屏幕阅读器隐藏的装饰（大厅主角插画）允许出血
    if (el.closest('[aria-hidden="true"]')) continue;

    let p = el.parentElement;
    let scrollable = false;
    let decorativeClip = false;
    while (p && p !== document.body) {
      const ps = getComputedStyle(p);
      const pr = p.getBoundingClientRect();
      const clips = /(auto|scroll)/.test(ps.overflowX + ps.overflowY) || ps.overflowX === 'hidden' || ps.overflowY === 'hidden';
      if (clips) {
        // 铺满视口的裁切容器说明内容是被屏幕边缘切掉的，要报；
        // 明显小于视口的容器是卡片/插画框，属于设计上的装饰裁切。
        if (pr.width >= W - 8 && pr.height >= H - 8) {
          // 铺满：继续往上看有没有更小的裁切容器
        } else if (/(auto|scroll)/.test(ps.overflowX + ps.overflowY) && pr.width <= W + 1) {
          scrollable = true;
        } else {
          decorativeClip = true;
        }
      }
      p = p.parentElement;
    }
    if (scrollable || decorativeClip) continue;

    bad.push({
      sel: `${el.tagName.toLowerCase()}.${String(el.className).split(' ').filter(Boolean).join('.')}`.slice(0, 70),
      dx: Math.round(dx),
      dy: Math.round(dy),
      rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
    });
  }

  const bySel = new Map();
  for (const b of bad) {
    const cur = bySel.get(b.sel);
    if (!cur || b.dx + b.dy > cur.dx + cur.dy) bySel.set(b.sel, b);
  }
  const de = document.documentElement;
  return {
    vw: W,
    vh: H,
    scroll: [de.scrollWidth, de.scrollHeight],
    overflow: [...bySel.values()].slice(0, 8),
  };
};

/** 一行式报告：有问题返回 false */
export function reportOverflow(tag, m, errors = [], options = {}) {
  const checkVerticalScroll = options.vertical !== false;
  const wrongScroll =
    m.scroll[0] > m.vw + 1 || (checkVerticalScroll && m.scroll[1] > m.vh + 1);
  if (m.overflow.length || errors.length || wrongScroll) {
    console.log(
      `!! ${tag} scroll=${m.scroll.join('x')} overflow=${JSON.stringify(m.overflow)}` +
        (errors.length ? ` errors=${JSON.stringify(errors.slice(0, 2))}` : ''),
    );
    return false;
  }
  console.log(`ok ${tag}`);
  return true;
}
