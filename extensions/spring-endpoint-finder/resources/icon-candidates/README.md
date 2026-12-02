# 活动栏图标候选

给 spring-endpoint-finder 活动栏准备的 6 个单色 SVG，会随主题色变色。风格刻意拉开，方便先筛选、再请同事投票。

这些是原创图形，没有使用 JetBrains 或 Spring 的商标图标。第 3、5 版只借鉴了「开口向右」的端点隐喻。

| 文件 | 名称 | 说明 |
|------|------|------|
| `01-list.svg` | 列表 | 第一版工具窗口风格：左侧方块 + 三横线 |
| `02-leaf-lines.svg` | 弧叶 | 向右开口的弧形叶子 + 三横线 |
| `03-open-right.svg` | 右开口 | 端口/端点：C 形开口向右，右侧一个节点 |
| `04-globe.svg` | 地球 | HTTP 端点的地球 |
| `05-open-lines.svg` | 开口出线 | C 形开口向右，三横线从开口伸出 |
| `06-cup-leaf.svg` | 杯与叶 | 上一版：叶子从杯中伸出 + 三横线（当前 `activitybar.svg`） |

`preview.png` 是深色/浅色、活动栏 24px 以及 32/64 的对照图。

选定后，把对应文件复制为上一级的 `activitybar.svg` 即可，不必改 `package.json`。
