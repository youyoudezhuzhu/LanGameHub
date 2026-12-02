import { useSyncExternalStore } from 'react';

const COMPACT_QUERY = '(max-height: 500px)';
const PORTRAIT_QUERY = '(orientation: portrait)';

/** 同一个 query 复用同一个 MediaQueryList，避免每次快照都新建对象 */
const mediaLists = new Map<string, MediaQueryList>();
function mediaOf(query: string): MediaQueryList {
  let m = mediaLists.get(query);
  if (!m) {
    m = window.matchMedia(query);
    mediaLists.set(query, m);
  }
  return m;
}

/** 订阅一个 media query 的变化 */
function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = mediaOf(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => mediaOf(query).matches,
    () => false,
  );
}

/** 横屏手机等矮屏幕（高度 ≤ 500px） */
export function useCompact(): boolean {
  return useMedia(COMPACT_QUERY);
}

export type Orientation = 'portrait' | 'landscape';

/** 当前是竖屏还是横屏；旋转手机时会更新，用于切换两套布局 */
export function useOrientation(): Orientation {
  return useMedia(PORTRAIT_QUERY) ? 'portrait' : 'landscape';
}

/** 竖屏（手机竖着拿）：很多牌桌需要专门的竖排布局 */
export function usePortrait(): boolean {
  return useMedia(PORTRAIT_QUERY);
}

/** 视口尺寸（随旋转 / 缩放更新），需要精确像素时用它 */
const EMPTY_VIEWPORT = { w: 0, h: 0 };
let viewportSnap = EMPTY_VIEWPORT;
function readViewport(): { w: number; h: number } {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (viewportSnap.w !== w || viewportSnap.h !== h) viewportSnap = { w, h };
  return viewportSnap;
}

export function useViewport(): { w: number; h: number } {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('resize', cb);
      window.addEventListener('orientationchange', cb);
      return () => {
        window.removeEventListener('resize', cb);
        window.removeEventListener('orientationchange', cb);
      };
    },
    // getSnapshot 必须返回稳定引用（Object.is 比较），否则会无限重渲染
    readViewport,
    () => EMPTY_VIEWPORT,
  );
}

/** 大屏幕上的座位放大倍数：1440×860 以下为 1，最大 1.5 */
function seatScale(): number {
  const s = Math.min(window.innerWidth / 1440, window.innerHeight / 860);
  return Math.round(Math.min(1.5, Math.max(1, s)) * 20) / 20;
}

export function useSeatScale(): number {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('resize', cb);
      window.addEventListener('orientationchange', cb);
      return () => {
        window.removeEventListener('resize', cb);
        window.removeEventListener('orientationchange', cb);
      };
    },
    seatScale,
    () => 1,
  );
}
