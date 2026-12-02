// 越界检测的公共实现（大厅体检与玩法体检共用）。
//
// 判定「这个元素算不算越界」时需要区分两种情况：
//   1. 元素真的被屏幕边缘切掉了（例如座位被甩到屏幕外）—— 必须报。
//   2. 元素是装饰性插画，被自己的小卡片 overflow:hidden 裁掉 —— 不报。
// 区分办法：看它的裁切祖先是不是「没铺满视口」。`.table` 是 inset:0 铺满的，
// 所以玩法里的越界仍然会被报出来；大厅卡片 `.gtile__art` 只有 118px 宽，属于装饰裁切。

/** 元素的可读标识：tag + class 名 */
export function describeEl(el) {
  return `${el.tagName.toLowerCase()}.${String(el.className).split(' ').filter(Boolean).join('.')}`.slice(0, 70);
}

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
      // 注意：MEASURE 会被 page.evaluate 序列化进页面执行，只能自包含，
      // 不能引用本模块的 describeEl 等标识符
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

// ---------------- 遮挡检测 ----------------
// 越界检测看不见「互相压住」的布局：两个元素都在视口内，但其中一个的可点区域
// 被另一个盖住（历史事故：德州注额筹码被座位胶囊盖死、矮横屏信息条压顶栏按钮）。
// 检测范围：可交互元素（按钮/链接/输入框）+ 带 chip 类的注额与信息条。
// 牌扇里的牌互相叠是刻意的（且不是 button），不在范围里。
// 弹层（sheet/dialog/overlay）盖住页面底层是正常交互：弹层里的元素只和同一弹层内的比。
export const MEASURE_OVERLAP = () => {
  // 同样会被 page.evaluate 序列化进页面执行，必须自包含
  const describe = (el) =>
    `${el.tagName.toLowerCase()}.${String(el.className).split(' ').filter(Boolean).join('.')}`.slice(0, 60);
  const SELECTOR =
    'button, a[href], input, select, textarea, label, [role="button"], [class*="chip"]';
  const OVERLAY = '[class*="sheet"], [class*="modal"], [class*="overlay"], dialog';
  // 同一手牌/牌扇容器里的元素互相叠是刻意的（扇形牌、多行手牌），整对跳过。
  // 从父级开始找：closest 会先命中元素自身，而牌元素自己的 class 就含 hand。
  const handRootOf = (el) => {
    let p = el.parentElement;
    while (p) {
      if (/(^|[\s_])(hand|fan)/.test(String(p.className))) return p;
      p = p.parentElement;
    }
    return null;
  };
  const visible = [];
  for (const el of document.querySelectorAll(SELECTOR)) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    if (cs.pointerEvents === 'none') continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    // 可见区域 = 自身矩形 ∩ 所有裁切祖先的矩形。
    // getBoundingClientRect 给的是未裁剪几何：滚动容器（着法列表、侧栏）里
    // 被裁掉的部分根本看不见，直接拿原始矩形比会误报遮挡。
    let vis = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    let p = el.parentElement;
    while (p && p !== document.body) {
      const ps = getComputedStyle(p);
      if (ps.overflowX !== 'visible' || ps.overflowY !== 'visible') {
        const c = p.getBoundingClientRect();
        vis.left = Math.max(vis.left, c.left);
        vis.top = Math.max(vis.top, c.top);
        vis.right = Math.min(vis.right, c.right);
        vis.bottom = Math.min(vis.bottom, c.bottom);
      }
      p = p.parentElement;
    }
    if (vis.right - vis.left < 2 || vis.bottom - vis.top < 2) continue;
    visible.push({ el, r: vis, ov: el.closest(OVERLAY) });
  }
  const occlusion = [];
  for (let i = 0; i < visible.length && occlusion.length < 8; i += 1) {
    for (let j = i + 1; j < visible.length && occlusion.length < 8; j += 1) {
      const a = visible[i];
      const b = visible[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      // 一方在弹层里另一方不在：模态盖底层，正常，跳过
      if ((a.ov && !b.ov) || (b.ov && !a.ov)) continue;
      if (a.ov !== b.ov) continue;
      const ha = handRootOf(a.el);
      if (ha && ha === handRootOf(b.el)) continue;
      const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (ox > 6 && oy > 6) {
        occlusion.push({
          a: describe(a.el),
          b: describe(b.el),
          ox: Math.round(ox),
          oy: Math.round(oy),
        });
      }
    }
  }
  return { occlusion };
};

/** 一行式报告：有遮挡返回 false */
export function reportOverlap(tag, m) {
  const list = m.occlusion ?? [];
  if (list.length) {
    console.log(`!! ${tag} occlusion=${JSON.stringify(list)}`);
    return false;
  }
  return true;
}
