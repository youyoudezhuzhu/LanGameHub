// 横竖屏一键体检：每款游戏在多个手机/平板尺寸下打开，
// 报告越界元素、横向滚动、可交互元素互相遮挡、以及「旋转后」是否仍然正常。
//
//   BASE=http://127.0.0.1:5199 GAMES=texas,sichuan SIZES=360x640,390x844,844x390 SHOT=1 node orientation-audit.mjs
//
// 输出里 `!!` 开头的是需要修的问题，`ok` 是通过的，`--` 是跳过。
// Saltline（射击游戏）是可选模块：装了才会一起测；没装会打印跳过而不是报错。

import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { MEASURE, MEASURE_OVERLAP, reportOverflow, reportOverlap } from './measure.mjs';

const base = process.env.BASE || 'http://127.0.0.1:8787';
const out = process.env.OUT || './.shots';
const games = (process.env.GAMES || '').split(',').filter(Boolean);
const sizes = (process.env.SIZES || '360x640,390x844,412x915,667x375,844x390,915x412,768x1024,1024x768')
  .split(',')
  .map((s) => {
    const [w, h] = s.split('x').map(Number);
    return { w, h };
  });
const shot = process.env.SHOT === '1';
const rotate = process.env.ROTATE !== '0';

// Saltline 走自己的入口 /games/saltline/（不是 #/play 路由），
// 是实时 3D 游戏：不用 networkidle（页面会持续联网），等固定时间让它起完画面。
const isSaltline = (game) => game === 'saltline';
const urlOf = (game) => (isSaltline(game) ? `${base}/games/saltline/` : `${base}/#/play/${game}`);
// Saltline 的启动等待在循环里单独处理（等标题菜单出现）；其余玩法等 0.9 秒让布局落定
const settleMs = () => 900;

mkdirSync(out, { recursive: true });

// saltline 是可选模块：只有 /api/status 报了它才测，否则打印跳过
let hasSaltline = false;
try {
  hasSaltline = Boolean((await (await fetch(`${base}/api/status`)).json()).saltline);
} catch {}

const browser = await chromium.launch();
let failures = 0;
let total = 0;

const check = async (tag, page, errors, file) => {
  total += 1;
  let ok = reportOverflow(tag, await page.evaluate(MEASURE), errors);
  let overlap = await page.evaluate(MEASURE_OVERLAP);
  if (overlap.occlusion.length) {
    // 石头飞行、筹码落位都有动画：先静置一会儿再复测，还叠才算真遮挡
    await page.waitForTimeout(900);
    overlap = await page.evaluate(MEASURE_OVERLAP);
  }
  ok = reportOverlap(tag, overlap) && ok;
  if (!ok) failures += 1;
  if (shot && file) await page.screenshot({ path: file });
  return ok;
};

for (const { w, h } of sizes) {
  for (const game of games) {
    if (isSaltline(game) && !hasSaltline) {
      console.log('-- saltline 模块未安装（需要 HUB_SALTLINE_SOURCE 构建产物），跳过');
      continue;
    }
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
    await page.goto(urlOf(game), {
      waitUntil: isSaltline(game) ? 'load' : 'networkidle',
      timeout: 25000,
    });
    if (isSaltline(game)) {
      // 启动画面在软件渲染下要 5-6 秒才进标题菜单，固定等待会量到 boot 进度条
      // （黑边滑入前也设计在屏幕外）。等菜单真正开到标题屏，再等黑边滑入动画（0.7s）落定。
      await page.waitForSelector('.menu[data-screen="title"]', { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(900);
    } else {
      await page.waitForTimeout(settleMs(game));
    }

    await check(`${game} ${w}x${h}`, page, errors, `${out}/${game}-${w}x${h}.png`);

    // 旋转：不刷新页面，检查重排后仍然正常
    if (rotate) {
      await page.setViewportSize({ width: h, height: w });
      await page.waitForTimeout(isSaltline(game) ? 1200 : 700);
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
