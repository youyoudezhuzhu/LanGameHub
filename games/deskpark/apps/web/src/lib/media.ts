import { useSyncExternalStore } from 'react';

/**
 * 视口状态中心：一个 fixed inset:0 的哨兵元素接 ResizeObserver。
 *
 * 为什么要哨兵——模拟视口（Playwright、浏览器面板）和部分内置 WebView 里，
 * window 的 resize 与 matchMedia 的 change 不会触发，页面只有元素尺寸变了才感知得到；
 * 哨兵元素铺满视口，视口一变它必然变，任何环境下都和 CSS 的重排同步。
 * 真浏览器里 window 事件也在，双保险（重复读快照是幂等的）。
 */
export type ViewportSnap = { w: number; h: number };

const EMPTY_VIEWPORT: ViewportSnap = { w: 0, h: 0 };
const listeners = new Set<() => void>();
let snap: ViewportSnap = EMPTY_VIEWPORT;
let started = false;

function readViewport(): boolean {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (snap.w === w && snap.h === h) return false;
  snap = { w, h };
  return true;
}

function startViewportWatch(): void {
  if (started || typeof document === 'undefined') return;
  started = true;
  readViewport();
  const sentinel = document.createElement('div');
  sentinel.setAttribute('aria-hidden', 'true');
  sentinel.style.cssText =
    'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;visibility:hidden;';
  document.documentElement.appendChild(sentinel);
  new ResizeObserver(() => {
    if (readViewport()) listeners.forEach((l) => l());
  }).observe(sentinel);
  window.addEventListener('resize', () => {
    if (readViewport()) listeners.forEach((l) => l());
  });
  window.addEventListener('orientationchange', () => {
    if (readViewport()) listeners.forEach((l) => l());
  });
}

function useViewportStore(): ViewportSnap {
  return useSyncExternalStore(
    (cb) => {
      startViewportWatch();
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => {
      startViewportWatch();
      return snap;
    },
    () => EMPTY_VIEWPORT,
  );
}

/** 视口尺寸（随旋转 / 缩放更新），需要精确像素时用它 */
export function useViewport(): ViewportSnap {
  return useViewportStore();
}

export type Orientation = 'portrait' | 'landscape';

/** 当前是竖屏还是横屏；旋转手机时会更新，用于切换两套布局。
 * 口径与 CSS 的 `orientation` 一致：高 ≥ 宽为竖屏。 */
export function useOrientation(): Orientation {
  const { w, h } = useViewportStore();
  return h >= w ? 'portrait' : 'landscape';
}

/** 竖屏（手机竖着拿）：很多牌桌需要专门的竖排布局 */
export function usePortrait(): boolean {
  const { w, h } = useViewportStore();
  return h >= w;
}

/** 牌桌竖排布局的统一断点：手机竖放（宽 ≤ 620px）。
 * 与 CSS 的 `@media (orientation: portrait) and (max-width: 620px)` 是同一标准，
 * 避免「JS 切了竖排、CSS 没切」的口径分裂；平板竖放（宽 > 620px）继续用横排。 */
export function usePhonePortrait(): boolean {
  const { w, h } = useViewportStore();
  return h >= w && w <= 620;
}

/** 横屏手机等矮屏幕（高度 ≤ 500px，与 CSS 的 max-height 断点一致） */
export function useCompact(): boolean {
  const { h } = useViewportStore();
  return h <= 500;
}

/** 大屏幕上的座位放大倍数：1440×860 以下为 1，最大 1.5 */
function seatScaleOf({ w, h }: ViewportSnap): number {
  const s = Math.min(w / 1440, h / 860);
  return Math.round(Math.min(1.5, Math.max(1, s)) * 20) / 20;
}

export function useSeatScale(): number {
  return useSyncExternalStore(
    (cb) => {
      startViewportWatch();
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => {
      startViewportWatch();
      return seatScaleOf(snap);
    },
    () => 1,
  );
}
