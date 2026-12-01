// 生产构建冒烟：大厅 + 12 款玩法渲染无报错、无 4xx/5xx
import { chromium } from 'playwright';
const base = process.env.BASE || 'http://127.0.0.1:8787';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true, locale:'zh-CN' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', e => errs.push('pageerror: ' + String(e).slice(0,140)));
p.on('response', r => { if (r.status() >= 400) errs.push(`${r.status()} ${r.url()}`); });
await p.goto(base + '/', { waitUntil:'networkidle' });
await p.waitForSelector('h2:has-text("游戏库")', { timeout: 20000 });
console.log('大厅卡片数:', await p.locator('article').count());
console.log('在线状态:', (await p.locator('.hub-status').innerText()).trim());
const games = ['doudizhu','guandan','texas','sichuan','xiangqi','chess','spellstones','onecard','hexisle','gemguild','snake','highcard'];
for (const g of games) {
  await p.goto(`${base}/#/play/${g}`);
  await p.waitForSelector('.table', { timeout: 20000 });
  await p.waitForTimeout(850);
  const t = await p.locator('.table').innerText();
  console.log(`  ${g}: ${t.length > 5 ? 'ok' : 'EMPTY'}`);
}
// 联机：建房
await p.goto(base + '/', { waitUntil:'networkidle' });
await p.locator('article').filter({ hasText: '国际象棋' }).first().getByRole('button', { name:'联机' }).click();
await p.getByRole('button', { name:'创建房间' }).click();
await p.waitForSelector('text=等待开局', { timeout: 15000 });
console.log('联机建房: ok');
console.log('errors:', errs.length ? errs : 'none');
await b.close();
process.exit(errs.length ? 1 : 0);
