// 大厅 + 设置面板 横竖屏检查
import { chromium } from 'playwright';
import { MEASURE, reportOverflow } from './measure.mjs';

const base = process.env.BASE || 'http://127.0.0.1:5199';
// 大厅是正常的滚动页面：只查横向越界，纵向滚动是设计
const LOBBY = { vertical: false };
const sizes = [
  [360, 640],
  [390, 844],
  [412, 915],
  [844, 390],
  [915, 412],
  [768, 1024],
  [1024, 768],
  [1280, 800],
  [1920, 1080],
];

const browser = await chromium.launch();
let failures = 0;
for (const [w, h] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < h, hasTouch: w < h });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 150)));
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  if (!reportOverflow(`lobby ${w}x${h}`, await page.evaluate(MEASURE, LOBBY), errors, LOBBY)) failures += 1;
  await page.screenshot({ path: `./.shots/lobby-${w}x${h}.png` });

  // 设置面板必须在视口内
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.waitForTimeout(500);
  const box = await page.evaluate(() => {
    const d = document.querySelector('[role="dialog"]');
    if (!d) return null;
    const r = d.getBoundingClientRect();
    return {
      l: Math.round(r.left),
      t: Math.round(r.top),
      w: Math.round(r.width),
      h: Math.round(r.height),
      vw: innerWidth,
      vh: innerHeight,
    };
  });
  const bad = box && (box.l < -1 || box.t < -1 || box.l + box.w > box.vw + 1 || box.t + box.h > box.vh + 1);
  if (bad || !box) {
    failures += 1;
    console.log(`!! 设置 ${w}x${h} ${JSON.stringify(box)}`);
  } else {
    console.log(`ok 设置 ${w}x${h}`);
  }
  await ctx.close();
}
await browser.close();
console.log(`\n大厅回归：${failures ? `${failures} 处需要修` : '全部通过'}`);
process.exit(failures ? 1 : 0);
