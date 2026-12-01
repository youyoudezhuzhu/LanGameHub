// 模拟内置 WebView 的关键约束：
//  1) 旋转时不重建页面（configChanges）→ 验证页面靠 CSS 自行重排
//  2) 全屏 API 可用 → 验证 requestFullscreen 生效
//  3) 路由上报 → 主机按钮显隐
import { chromium } from 'playwright';
const base = process.env.BASE || 'http://127.0.0.1:8788';
const b = await chromium.launch();
let pass=0, fail=0;
const ck=(n,ok,x='')=>{ok?pass++:fail++;console.log(`${ok?'ok':'!!'} ${n}${x?' '+x:''}`)};

const ctx = await b.newContext({ viewport:{width:390,height:844}, hasTouch:true, isMobile:true });
const p = await ctx.newPage();
await p.goto(base + '/#/play/xiangqi', { waitUntil:'networkidle' });
await p.waitForTimeout(1200);

// 记录页面是否被重建（内置 WebView 声明了 configChanges，旋转不重建）
await p.evaluate(() => { window.__marker = 'alive'; });

const sizes = [[390,844],[844,390],[412,915],[915,412]];
for (const [w,h] of sizes) {
  await p.setViewportSize({ width:w, height:h });
  await p.waitForTimeout(700);
  const s = await p.evaluate(() => {
    const de = document.documentElement;
    const board = document.querySelector('.gb.is-live');
    const r = board?.getBoundingClientRect();
    return {
      alive: window.__marker === 'alive',
      scrollW: de.scrollWidth, scrollH: de.scrollHeight, vw: innerWidth, vh: innerHeight,
      boardW: r ? Math.round(r.width) : 0,
      overflowX: de.scrollWidth > innerWidth + 1,
    };
  });
  ck(`${w}x${h} 页面未重建且无横向溢出`, s.alive && !s.overflowX, `棋盘=${s.boardW}px`);
}

// 全屏 API（网页端全屏按钮走的就是这个）
await p.setViewportSize({ width:390, height:844 });
await p.waitForTimeout(500);
const fsBtn = p.getByRole('button', { name:'全屏' });
ck('对局里有全屏按钮', await fsBtn.count() === 1);
if (await fsBtn.count() === 1) {
  await fsBtn.click(); await p.waitForTimeout(600);
  const fs = await p.evaluate(() => !!document.fullscreenElement);
  ck('全屏生效（WebView 会走 onShowCustomView）', fs);
  const exitBtn = p.getByRole('button', { name:'退出全屏' });
  ck('全屏后可退出', await exitBtn.count() === 1);
  if (await exitBtn.count() === 1) {
    await exitBtn.click(); await p.waitForTimeout(600);
    ck('已退出全屏', await p.evaluate(() => !document.fullscreenElement));
  }
}
await b.close();
console.log(`\n${pass}/${pass+fail} 通过`);
