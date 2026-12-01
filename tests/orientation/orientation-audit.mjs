// 横竖屏一键体检：每款游戏在多个手机/平板尺寸下打开，
// 报告越界元素、横向滚动、以及「旋转后」是否仍然正常。
//
//   BASE=http://127.0.0.1:5199 GAMES=texas,sichuan SIZES=360x640,390x844,844x390 SHOT=1 node orientation-audit.mjs
//
// 输出里 `!!` 开头的是需要修的问题，`ok` 是通过的。

import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { MEASURE, reportOverflow } from './measure.mjs';

const base = process.env.BASE || 'http://127.0.0.1:8787';
const out = process.env.OUT || './.shots';
const games = (process.env.GAMES || '').split(',').filter(Boolean);
const sizes = (process.env.SIZES || '360x640,390x844,412x915,844x390,915x412,768x1024,1024x768')
  .split(',')
  .map((s) => {
    const [w, h] = s.split('x').map(Number);
    return { w, h };
  });
const shot = process.env.SHOT === '1';
const rotate = process.env.ROTATE !== '0';

mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
let failures = 0;
let total = 0;

const check = async (tag, page, errors, file) => {
  total += 1;
  const ok = reportOverflow(tag, await page.evaluate(MEASURE), errors);
  if (!ok) failures += 1;
  if (shot && file) await page.screenshot({ path: file });
  return ok;
};

for (const { w, h } of sizes) {
  for (const game of games) {
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      deviceScaleFactor: 1,
      isMobile: w < h,
      hasTouch: true,
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/navigator\.vibrate/.test(m.text()))
        errors.push(m.text().slice(0, 160));
    });
    await page.goto(`${base}/#/play/${game}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(900);

    await check(`${game} ${w}x${h}`, page, errors, `${out}/${game}-${w}x${h}.png`);

    // 旋转：不刷新页面，检查重排后仍然正常
    if (rotate) {
      await page.setViewportSize({ width: h, height: w });
      await page.waitForTimeout(700);
      await check(
        `${game} ${w}x${h}→${h}x${w}`,
        page,
        errors,
        `${out}/${game}-rotated-${h}x${w}.png`,
      );
    }
    await ctx.close();
  }
}

await browser.close();
console.log(`\n${total - failures}/${total} 通过，${failures} 处需要修`);
process.exit(failures ? 1 : 0);
