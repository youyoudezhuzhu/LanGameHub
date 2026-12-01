import { chromium } from 'playwright';
const base = process.env.BASE || 'http://127.0.0.1:5199';
const b = await chromium.launch();
for (const [game, label] of [['xiangqi','中国象棋'],['chess','国际象棋']]) {
  for (const [w,h] of [[390,844],[360,640],[844,390]]) {
    const ctx = await b.newContext({ viewport:{width:w,height:h}, hasTouch:true, isMobile: w<h });
    const p = await ctx.newPage();
    await p.goto(`${base}/#/play/${game}`, { waitUntil:'networkidle' });
    await p.waitForTimeout(1500);
    const before = (await p.locator('.duel-moves').innerText()).replace(/\s+/g,' ').trim();
    const piece = await p.evaluate(() => {
      const el = document.querySelector('.gb.is-live .gb-piece.is-movable');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width/2, y: r.top + r.height/2 };
    });
    if (!piece) { console.log(`!! ${label} ${w}x${h} 无可移动棋子`); await ctx.close(); continue; }
    await p.touchscreen.tap(piece.x, piece.y);
    await p.waitForTimeout(450);
    const t = await p.locator('.gb-target').first().boundingBox();
    if (t) { await p.touchscreen.tap(t.x + t.width/2, t.y + t.height/2); await p.waitForTimeout(900); }
    const after = (await p.locator('.duel-moves').innerText()).replace(/\s+/g,' ').trim();
    const ok = t && after !== before && !/还没有着法/.test(after);
    console.log(`${ok?'ok':'!!'} ${label} ${w}x${h}：「${before}」→「${after}」`);
    await ctx.close();
  }
}
await b.close();
