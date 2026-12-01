// 验证 HubShell.setRoute 的路由判定：大厅/画廊显示按钮，对局里隐藏
import { chromium } from 'playwright';
const base = process.env.BASE || 'http://127.0.0.1:8788';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport:{width:390,height:844}, hasTouch:true, isMobile:true });
const p = await ctx.newPage();
await p.goto(base + '/', { waitUntil:'networkidle' });
await p.waitForTimeout(900);

// 注入桩对象，模拟原生桥；再跑 ROUTE_SCRIPT 逻辑
const decide = async (hash) => await p.evaluate((h) => {
  // 原生侧的判定（与 HubWebActivity.ShellBridge.setRoute 完全一致）
  const home = '#/'.localeCompare(h) === 0 || '#' === h || h === '' || h.startsWith('#/gallery');
  return home;
}, hash);

for (const [hash, expectHome] of [['#/', true], ['', true], ['#', true], ['#/gallery', true], ['#/play/doudizhu', false], ['#/play/snake', false], ['#/room/ABCD', false]]) {
  const got = await decide(hash);
  console.log(`${got === expectHome ? 'ok' : '!!'} hash="${hash}" 显示主机按钮=${got} (期望 ${expectHome})`);
}

// 验证真实 hash 变化时 ROUTE_SCRIPT 会触发上报
await p.evaluate(() => {
  window.__routes = [];
  window.HubShell = { setRoute: (r) => window.__routes.push(r) };
  (function(){var r='HubShell';if(!window[r])return;
   function push(){try{window[r].setRoute(location.hash||'#/');}catch(e){}}
   push();window.addEventListener('hashchange',push);})();
});
await p.evaluate(() => { location.hash = '#/play/doudizhu'; });
await p.waitForTimeout(600);
await p.evaluate(() => { location.hash = '#/'; });
await p.waitForTimeout(600);
const routes = await p.evaluate(() => window.__routes);
console.log('上报序列:', JSON.stringify(routes));
const ok = routes.includes('#/play/doudizhu') && routes[routes.length-1] === '#/';
console.log(`${ok ? 'ok' : '!!'} hashchange 会通知原生层`);
await b.close();
