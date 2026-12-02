// 全量回归：12 款玩法（+装了的 Saltline）× 8 档视口（含旋转） + 大厅/设置 9 档
// 用法：BASE=http://127.0.0.1:5199 node full-regression.mjs
import { spawn } from 'node:child_process';

const base = process.env.BASE || 'http://127.0.0.1:5199';
const GAMES = 'doudizhu,guandan,texas,sichuan,xiangqi,chess,spellstones,onecard,hexisle,gemguild,snake,highcard,saltline';
const SIZES = '360x640,390x844,412x915,667x375,844x390,915x412,768x1024,1024x768';

const run = (script, env) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [script], {
      env: { ...process.env, ...env },
      stdio: 'inherit',
    });
    child.on('exit', (code) => resolve(code ?? 1));
  });

let failures = 0;
console.log('=== 12 款玩法（+装了的 Saltline）× 8 档视口（含旋转） ===');
if (await run('orientation-audit.mjs', { BASE: base, GAMES, SIZES })) failures += 1;

console.log('\n=== 大厅 + 设置 9 档 ===');
if (await run('lobby-audit.mjs', { BASE: base })) failures += 1;

console.log(`\n${failures ? `✗ ${failures} 组回归失败` : '✓ 全量回归通过'}`);
process.exit(failures ? 1 : 0);
