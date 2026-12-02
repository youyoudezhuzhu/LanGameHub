# 横竖屏 / 内置窗口验收脚本

这些脚本用 Playwright 打开真实页面，按视口尺寸检查布局是否越界，
并模拟旋转、全屏、路由上报等交互。**它们不进 APK，只是开发期验收工具。**

## 准备

```bash
cd tests/orientation
npm install
npx playwright install chromium
```

## 用法

先起一个服务。推荐用 vite 开发服务器（改代码即时生效）：

```bash
cd games/deskpark
npx vite --port 5199 --host 0.0.0.0        # 然后 BASE=http://127.0.0.1:5199
```

或者用编译后的产物（更接近真机）：

```bash
cd games/deskpark && npm run build
LAN_HUB=1 HOST=0.0.0.0 PORT=8787 STATIC_DIR="$PWD/apps/web/dist" node apps/server/dist/main.js
# 然后 BASE=http://127.0.0.1:8787
```

| 脚本 | 作用 |
| --- | --- |
| `orientation-audit.mjs` | 12 款玩法（+装了的 Saltline）× 多档视口，检查越界 + 遮挡 + 旋转后重排 |
| `lobby-audit.mjs` | 大厅与设置面板，9 档视口 |
| `full-regression.mjs` | 上面两个一起跑，一次出总结论 |
| `verify-move2.mjs` | 竖屏下真的能选中棋子并落子 |
| `verify-route.mjs` | `HubShell` 路由上报（决定「主机」按钮显隐） |
| `verify-webview-sim.mjs` | 模拟内置 WebView：旋转不重建、全屏 API 生效 |
| `smoke-prod.mjs` | 生产构建冒烟：大厅、12 款玩法、联机建房无报错 |

常用环境变量：

```bash
BASE=http://127.0.0.1:5199          # 被测地址，默认 http://127.0.0.1:8787
GAMES=texas,sichuan                 # 只测指定玩法
SIZES=390x844,844x390               # 只测指定视口
SHOT=1                              # 保存截图到 ./.shots/
ROTATE=0                            # 跳过旋转用例
```

## 判定规则

**越界**：元素的包围盒超出视口 1px 以上就算越界，以下情况豁免：

- 元素被 `overflow: auto/scroll` 的祖先接管（设计上可滚动）；
- 元素被**明显小于视口**的 `overflow: hidden` 容器裁掉（卡片里的装饰插画）；
- 元素在 `aria-hidden="true"` 的装饰子树里。

铺满视口的 `overflow: hidden` 容器（`.table` 就是 `inset: 0`）**不豁免**，
所以玩法里被屏幕边缘切掉的内容依然会被报出来。

**遮挡**：可交互元素（按钮 / 链接 / 输入框）和带 chip 类的注额、信息条之间，
按「可见区域」（∩ 所有裁切祖先）算矩形交叠超过 6×6px 报错。
牌扇里的牌互相叠是刻意的（同一 hand/fan 容器内的牌跳过）；
弹层（sheet/dialog）盖住底层是正常交互，弹层内的元素只和同弹层内的比；
`pointer-events: none` 的元素不参与（点击可以穿过去）。

## 为什么有旋转用例

每档视口除了静态检查，还会**不刷新页面**地把视口转 90° 再查一次。
这能抓出「只在挂载时算一次布局」的 bug——这类问题在真机上表现就是
「转屏后还是旧的排版」，静态检查发现不了。
