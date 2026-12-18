# 归档前终版界面优化与文档收官 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在严格保持既有自动选课核心逻辑、DOM ID 合约与 `window.grab` 接口零破坏的前提下，完成控制面板视觉与交互体验升级、修复 UI 绑定层既有缺陷（含宿主时间冲突/弹窗按钮扫描防自污染）、补齐回归测试，并更新大四毕业归档版 `README.md` 与 Fork 二次开发指南。

**Architecture:** 维持 `courseGrabber.js` 单文件零依赖架构。核心选课与启停函数（含 `startGrabbing`、`stopGrabbing`、`checkTimeConflictWarning`、`selectTeachingClass`、`dropCourse` 等）保持字节级只读不动；非 UI 区仅允许两处最小改动：（1）`log()` 末尾追加 `try/catch` 包裹的 `uiLogHook` 回调；（2）`attemptGrabSingleCourse` 换课分支移除紧贴 `log()` 的 3 处重复手工 `addUILog` 调用。所有视觉升级、宿主关键词零宽脱敏、滑窗签名日志折叠、运行态派生指标、就地徽章更新、行内课程编辑器（运行期安全锁定）及定时按钮复位全部收敛于 `// ========== UI界面 ==========` 模块内。

**Tech Stack:** 原生 JavaScript (ES6+)、CSS Variables (`color-scheme: dark`)、Node.js `node:test` + `node:vm`、Playwright + Chrome 本地离线隔离夹具验证。

---

## 文件结构与职责边界

- Modify: `courseGrabber.js`
  - 第 1 行：将 `（持续维护、更新中）` 更新为 `（已归档，欢迎 Fork 二次开发）`。
  - 全局状态区与 `log()`（约 154、344–372 行）：声明 `let uiLogHook = null;`，在 `log()` 完成 `console.log` 后安全调用 `uiLogHook(type, message, courseCode)`。
  - `attemptGrabSingleCourse()` 换课分支（约 1712–1716、1726–1727、1735–1736 行）：仅移除紧跟 `log()` 的 3 处重复 `addUILog && addUILog(...)`，其余核心函数（含 `startGrabbing` 的 `needsFiltering` IIFE）一字不改。
  - `// ========== UI界面 ==========` 区域（约 2328–3322 行）：实现 `escapeHtml`、`sanitizeUITextForHostDOM`、深海战术控制台 v2.4 样式与底部常驻主控坞布局、视口钳制拖拽、运行态派生指标与按钮同步、卡片就地徽章更新、待机行内课程编辑（运行/定时态自动锁定防在途竞态）、滑窗按签名去重日志面板、以及定时按钮事件复位与 `cg-timer-pulse` 动画修复（同时移除定时分支原 3198、3215、3276 行紧邻 `log()` 的 3 处重复 `addUILog`）。
- Modify: `tests/ui-control-panel-contract.test.cjs`
  - 原封不动保留既有 `createDocument()` 与前 3 条合约测试（确保新代码在既有极简 DOM 桩上同样零异常通过）；新增 `createInteractiveHarness()` 可控时钟/假定时器/全树查询桩与 6 条行为回归测试。
- Modify: `README.md`
  - 顶部新增归档徽章与 **📌 仓库归档说明**（说明作者大四无法继续访问选课系统、正式归档原因与致谢），更新界面与操作说明，并将原贡献章节升级为 **🍴 Fork 与各校选课系统二次开发指南**。

---

### Task 1: 构建完整可控 VM 测试夹具与失败回归测试（TDD Red）

**Files:**
- Modify: `tests/ui-control-panel-contract.test.cjs`
- Test: `tests/ui-control-panel-contract.test.cjs`

- [ ] **Step 1: 在保留原有 3 项测试与旧桩不动的前提下，于 `tests/ui-control-panel-contract.test.cjs` 末尾追加 `createInteractiveHarness()` 与 6 项回归测试**

`createInteractiveHarness()` 必须显式提供以下确定性桩能力，确保 Red 阶段每一项失败均为**业务断言失败（`AssertionError`）**而非缺桩 `TypeError` / `ReferenceError`：
1. **完整轻量 DOM 树桩**：
   - 每个伪造元素维护 `tagName`、`parentElement`、`children`、`style`、`classList`（`add`/`remove`/`toggle`/`contains`）、`value`、`textContent`（未显式赋叶子文本时递归拼接子节点 `textContent` + 静态模板去标签文本，模拟真实 DOM 祖先 `textContent` 聚合行为以真实检验 `checkTimeConflictWarning` 全树扫描！）、`disabled`、`onclick`、`onkeydown`、`oninput`、`onmousedown`、`firstChild`、`lastChild`、`appendChild(child)`、`removeChild(child)`、`closest(sel)`、`querySelector(sel)`、`querySelectorAll(sel)`。
   - `innerHTML` setter：赋空串 `""` 时同步清空 `this.children = []` 并从 `elements` 映射表移除旧子孙 ID；赋非空 HTML 时解析所有带 `id="..."` 或 `<button>` / `<input>` 标签的子节点挂载进 `this.children`（建立 `parentElement` 链并提取按钮标签内文本），使 `document.querySelectorAll("*")` 与 `document.querySelectorAll('button, input[type="button"], a')` 能真实遍历到 `#courseGrabberUI` 内部所有日志、徽章与按钮。
2. **可控假时钟与定时器队列**：
   - 维护 `nowMs = Date.parse("2026-12-18T12:00:00Z")`，构造继承/代理 `Date` 的 `FakeDate`（无参 `new FakeDate()` 返回基于 `nowMs` 的 `Date` 实例，带参 `new FakeDate(arg)` 走原生解析，`FakeDate.now()` 返回 `nowMs`）。
   - 实现 `setInterval` / `clearInterval` / `setTimeout` / `clearTimeout` 任务表及 `advanceTime(ms)` 推进器（按到期时间顺序推进 `nowMs` 并触发周期/单次回调），便于精确驱动每秒轮询、1s 状态刷新与 100ms 倒计时。
3. **弹窗与环境间谍桩**：
   - 同时在 VM 顶层全局与 `window` 对象注入同一份 `alert`、`confirm`（默认返回 `true` 并计数）、`prompt`（记录调用次数 `promptCalls` 并默认返回 `null`）与 `Notification` 桩。

在此夹具上新增 6 项回归测试：
1. **真实多轮空轮询日志桥接、滑窗折叠与清空**：添加两门课后调用 `window.grab.start()`，通过 `advanceTime(4000)` 驱动 4 轮真实轮询（含每轮心跳、两门课交替的 `找到 0 个教学班` + `未找到教学班，尝试重新展开课程`、以及第 3 轮触发的 `refreshCourseList`），断言：（a）`#cg-log-area` 非空且不含 `第 N 次尝试抢课` 心跳行；（b）4 轮交替轮询后日志节点总数受滑窗按签名去重控制（`<= 6` 条且出现 `×` 重复计数），不会随轮数线性膨胀；（c）点击 `#cg-clear-log-btn` 后 `logArea.children.length === 0`。
2. **宿主 `checkTimeConflictWarning` 与全局按钮扫描零自污染**：在面板挂载后添加课程、执行 `window.grab.status()`（输出 `"时间冲突教学班: 0个"`）、通过 `window.log("🛑 教学班 计算机控制-0001 时间冲突！", "error", "23306047")` 写入冲突日志并渲染冲突状态徽章后，断言整个 `document.querySelectorAll("*")` 中没有任何元素的 `textContent` 命中 `"时间冲突"` / `"时间有冲突"` / `"上课时间与其他教学班有冲突"`，且 `#courseGrabberUI` 内没有任何 `<button>` 的 `textContent` 包含 `"确定"` / `"确认"` / `"提交"` / `"OK"` / `"取消"` / `"关闭"` / `"选课"` / `"退选"`。
3. **运行态派生指标与控制台启停按钮自动同步**：启动抢课后断言 `#cg-start-btn.disabled === true`、`#cg-stop-btn.disabled === false`、`#cg-metric-active.textContent === "1"`；直接调用控制台 `window.grab.stop()` 并推进 `advanceTime(1000)` 触发 `updateStatusDisplay` 后，断言 `#cg-start-btn.disabled === false`、`#cg-stop-btn.disabled === true`，且停机态 `#cg-metric-active.textContent === "0"`（即使 `grab.status().status.activeCourses` 仍保留原数组以兼容旧 API）。
4. **HTML 转义、无 `prompt` 行内编辑与每秒状态刷新不丢输入**：待机态添加课程 `C++ & <数据结构>`，断言 `#cg-course-list.innerHTML` 包含 `&lt;数据结构&gt;` 且无裸 `<数据结构>`；调用 `window.editCourseUI(0)` 断言 `promptCalls === 0` 且渲染出 `#cg-edit-priority-0`、`#cg-edit-time-0`、`#cg-edit-teacher-0`、`#cg-edit-replace-0`；修改编辑框值尚未保存时，调用 `advanceTime(3000)` 触发 3 次 `updateStatusDisplay` 刷新，断言编辑框未保存输入值保持不变；调用 `window.saveCourseEditUI(0)` 后配置成功更新为新优先级与过滤词。
5. **运行期与定时等待期安全锁定课程增删改**：启动 `window.grab.start()` 后，断言 `#cg-add-course.disabled === true`，此时调用 `window.editCourseUI(0)` 或 `window.removeCourseUI(0)` 均被安全拦截（`TARGET_COURSES` 不变，避免在途异步退选/选课竞态）；调用 `window.grab.stop()` 恢复待机后可正常删除课程。
6. **定时开抢倒计时归零后 `#cg-schedule-btn` 事件复位可重设**：添加课程后设定 5 秒后开抢，点击 `#cg-schedule-btn` 进入倒计时；推进 `advanceTime(5500)` 自动开抢，再调用 `window.grab.stop()` 停止后，填入新的未来时间再次点击 `#cg-schedule-btn`，断言成功重新进入定时倒计时状态（`#cg-timer-display.style.display === "block"`），证明 `onclick` 已正确重绑而非卡在 `cancelScheduledStart`。

- [ ] **Step 2: 运行测试套件，确认旧 12 项全绿、新 6 项全部以 `AssertionError` 失败**

Run:
```bash
node --test tests/courseGrabber-selected-courses.test.mjs tests/ui-control-panel-contract.test.cjs
```
Expected: 既有 12 项测试全部 PASS；新增 6 项测试全部以 `AssertionError` FAIL（无 `ReferenceError` / `TypeError`）。

---

### Task 2: 实现日志桥接、防宿主污染 UI 系统、状态同步、行内编辑与定时修复

**Files:**
- Modify: `courseGrabber.js`
- Test: `tests/courseGrabber-selected-courses.test.mjs`, `tests/ui-control-panel-contract.test.cjs`

- [ ] **Step 1: 接入最小 `uiLogHook` 并移除 6 处重复手工 `addUILog`（核心函数其余代码零改动）**

1. 在 `courseGrabber.js` 全局状态区（约第 154 行后）新增：
   ```javascript
   let uiLogHook = null; // UI 日志桥接回调（仅面板初始化后注入）
   ```
2. 在 `log()`（约第 371 行 `switch` 结束后）追加：
   ```javascript
   if (typeof uiLogHook === "function") {
     try {
       uiLogHook(type, message, courseCode);
     } catch (e) {
       // 忽略 UI 日志异常，确保绝不干扰抢课主循环
     }
   }
   ```
3. 在 `attemptGrabSingleCourse()` 换课分支（原第 1712–1716、1726–1727、1735–1736 行）删除紧跟在 `log(...)` 下方的 3 处 `addUILog && addUILog(...)`；`startGrabbing()` 等其余核心函数保持一字不改。

- [ ] **Step 2: 在 `// ========== UI界面 ==========` 区域实现安全转义、宿主扫描脱敏与滑窗日志引擎**

在 `createUI()` 上方（`// ========== UI界面 ==========` 区域内）定义 UI 专用状态与纯辅助函数：
1. `escapeHtml(value)`：转义 `&`、`<`、`>`、`"`、`'`。
2. `sanitizeUITextForHostDOM(text)`：将字符串中的 `"时间冲突"` 替换为 `"时间\u200B冲突"`、`"时间有冲突"` 替换为 `"时间\u200B有冲突"`、`"上课时间与其他教学班有冲突"` 替换为 `"上课时间与其他教学班\u200B有冲突"`，确保 `#courseGrabberUI` 及其祖先 `document.body.textContent` 永不命中 `checkTimeConflictWarning()` 的 4 个检测词。
3. 滑窗按签名折叠日志状态与逻辑：
   - 过滤规则：`uiLogHook` 收到消息时，跳过 `/^第 \d+ 次尝试抢课\b/` 心跳，以及以 `"🔍 过滤器检查 -"` 或 `"   "`（三空格缩进明细）开头的逐班过滤调试子行。
   - 里程碑分代：`let uiLogEpoch = 0; let uiLogEntries = [];`（与 `#cg-log-area.children` 同步维护元数据 `{ el, epoch, key, count, baseText }`）。当 `type === "success" || type === "error"` 或消息涉及启停/定时/课程配置变更时递增 `uiLogEpoch`，不与旧轮询折叠；普通轮询 `info`/`warning` 消息在同一 `uiLogEpoch` 的最近 30 条记录中按 `key = `${type}::${safeMessage}`` 查找匹配项，命中则就地更新 `el.textContent = `[${time}] ${safeMessage} ×${++entry.count}``（或更新子节点），未命中则追加新节点并在超出 100 条时同步裁剪 DOM 与 `uiLogEntries`。
   - `clearUILogs()`：清空 `#cg-log-area` 子节点（兼容 `removeChild` 与 `innerHTML = ""`）并重置 `uiLogEntries = []`、`uiLogEpoch++`。

- [ ] **Step 3: 升级深海战术控制台 v2.4 样式、常驻主控坞布局、行内编辑器与定时复位**

1. **CSS 与布局（`createUI`）**：
   - `#courseGrabberUI` 保留全部既有 CSS 变量，新增 `color-scheme: dark;`、`font-variant-numeric: tabular-nums;` 与宿主 Bootstrap 3 表单/按钮样式隔离规则。
   - 头部 `.cg-header` 内保留 `.cg-title` 与 `#cg-minimize-btn` / `#cg-close-btn`，新增 `.cg-minimized-summary`（`#cg-minimized-text`），使 `.cg-minimized` 呈现为紧凑的实时状态胶囊而非空白方块。
   - 状态区保留 `#cg-status-display` 与 `#cg-status-text`，并内嵌三格实时指标卡：`#cg-metric-attempts`（轮询）、`#cg-metric-active`（监控中）、`#cg-metric-selected`（已选上）。
   - 添加课程区：第一行为双列带微标签网格（`#cg-course-code` + `#cg-course-priority`）；可选条件收纳于 `<details class="cg-advanced-details" id="cg-advanced-filters">`，摘要栏附 `#cg-filter-draft-badge` 实时提示已填筛选项数；提交按钮 `#cg-add-course` 文案为 `+ 添加课程`（高对比亮色符号，淘汰暗黑不可见 Emoji）；各输入框绑定 `onkeydown` 支持 `Enter` 提交。
   - 目标课程列表区：标题右侧附 `#cg-course-count-badge`；每张卡片带独立状态徽章节点 `id="cg-course-state-${index}"`（文案取自 `待启动` / `监控中` / `抢课中` / `已选上` / `排课受阻` / `失败停用`，不含任何宿主冲突关键词），操作按钮采用高对比内联 SVG 图标（`textContent` 为空或纯图标符号，附 `title` 与 `aria-label`）。
   - 定时开抢区：`#cg-schedule-time` 增加 `step="1"`；`#cg-schedule-btn` 初始与复位文案统一为 `⏰ 设定`，倒计时期间文案为 `⏰ 撤回`（彻底避开 `"确定"` / `"取消"`）。
   - 运行日志区：标题右侧增加 `#cg-clear-log-btn`（文案 `🧹 清空`）。
   - 底部常驻主控坞 `.cg-footer`：独立于 `.cg-body` 滚动容器之外，放置 `#cg-start-btn`（`🚀 开始抢课`）、`#cg-stop-btn`（`⏹️ 停止`）、`#cg-status-btn`（`📊 查看状态`）、`#cg-debug-btn`（`🔍 调试`），确保首屏始终可触达。
2. **交互闭环与状态同步**：
   - `makeDraggable(element)`：忽略 `.cg-controls` 点击；支持 `document.addEventListener` 时用独立监听器并按视口宽高安全钳制坐标，回退兼容 `document.onmousemove`。
   - `updateStatusDisplay()`：
     - 更新 `#cg-status-text`、`#cg-minimized-text`、`#cg-metric-attempts`（`attemptCount`）、`#cg-metric-active`（`isRunning ? activeCourses.size : 0`）、`#cg-metric-selected`（`selectedCourses.size`）。
     - 同步按钮禁用态：`#cg-start-btn.disabled = Boolean(isRunning || isScheduled)`、`#cg-stop-btn.disabled = !isRunning`、`#cg-add-course.disabled = Boolean(isRunning || isScheduled)`。
     - 若进入 `isRunning || isScheduled` 且 `editingCourseIndex !== null`，自动关闭编辑态并刷新一次列表；待机态下仅当 `TARGET_COURSES` 序列化签名发生变化且 `editingCourseIndex === null` 时才调用 `updateCourseList()`，其余时刻**仅就地更新 `#cg-course-state-${index}` 的 `textContent` / `className` 及卡片编辑/删除按钮的 `disabled` 属性**，绝不重建 `list.innerHTML`。
   - `window.editCourseUI(index)` / `window.saveCourseEditUI(index)` / `window.cancelCourseEditUI()` / `window.removeCourseUI(index)`：
     - 入口统一检查 `if (isRunning || isScheduled)`，若在运行或定时等待中则记录提示日志并拒绝修改，从根源消除在途退选/选课异步竞态。
     - 待机态且 `#cg-course-list` 存在时，`editCourseUI(index)` 展开卡片内联表单（`#cg-edit-priority-${index}`、`#cg-edit-time-${index}`、`#cg-edit-teacher-${index}`、`#cg-edit-replace-${index}`，按钮文案为 `💾 保存` 与 `↩ 返回`），绝不调用 `prompt()`。
   - `setScheduledStart` / `cancelScheduledStart` / `updateCountdown`：
     - 抽出 `handleScheduleSubmit()`，在倒计时归零触发与手动撤回时均将 `#cg-schedule-btn.onclick` 正确重绑回 `handleScheduleSubmit`；移除定时分支紧邻 `log()` 的 3 处重复 `addUILog`；将最后 10 秒闪烁动画修正为 `"cg-timer-pulse 0.6s infinite"` 并在复位时清空 `timerDisplay.style.animation = ""`。

- [ ] **Step 4: 运行语法检查与全部 18 项测试（TDD Green）**

Run:
```bash
node --check courseGrabber.js && node --test tests/courseGrabber-selected-courses.test.mjs tests/ui-control-panel-contract.test.cjs
```
Expected: `node --check` 零错误，全部 18 项测试（9 项选退课单测 + 3 项既有 UI 合约 + 6 项新增行为回归）100% PASS。

---

### Task 3: 离线隔离下真实浏览器多视口与正方教务快照视觉验收

**Files:**
- Verify: `tests/ui-control-panel-fixture.html`
- Verify: `web结构/展开后页面结构/自主选课.html`

- [ ] **Step 1: 使用 Playwright + Chrome 在离线路由隔离下执行多视口自动化交互与截图验收**

执行离线隔离验证脚本：
1. 通过 `page.route("**/*", ...)` 仅放行本地 `file://` 静态样式与页面资源，拦截并静默中止所有外部 `http(s)://` 请求及正方快照 `zzxkYzb.js` 初始化发起的动态 XHR/POST 请求，确保完全离线可重复。
2. 在 `tests/ui-control-panel-fixture.html` 上断言全流程（默认态、展开可选筛选、添加多门课、行内编辑、定时设定与撤回、启动/停止抢课、胶囊最小化、`1280×800` 桌面与 `390×844` 窄屏）**总计 0 `pageerror`、0 `console.error`**，且在 `1280×800` 视口下无需滚动即可看到底部 `.cg-footer` 的「🚀 开始抢课」按钮（元素 `boundingBox` 完全处于 `800px` 视口高度内）。
3. 在 `web结构/展开后页面结构/自主选课.html` 上先记录注入前宿主基线错误数，再注入 `courseGrabber.js` 并执行添加课程、行内编辑、查看状态、调试与最小化交互，断言**注入后新增 `pageerror === 0`、新增 `console.error === 0`**，并输出多状态高清截图人工复核视觉层次与 Bootstrap 3 样式隔离效果。

---

### Task 4: 更新大四归档版 `README.md` 与脚本头注释

**Files:**
- Modify: `README.md`
- Modify: `courseGrabber.js:1`

- [ ] **Step 1: 更新 `courseGrabber.js` 首行状态注释与 `README.md` 归档说明及 Fork 二次开发指南**

1. `courseGrabber.js` 第 1 行更新为：
   `// 仓库地址（已归档，欢迎 Fork 二次开发）: https://github.com/ceilf6/Auto_courseGrabber`
2. `README.md` 顶部增加 `status-archived` 徽章与醒目的 **📌 仓库归档说明（Archive Notice）**：
   - 说明作者已大四，后续都访问不了学校的选课系统，无法继续针对各校页面做实测、问题复现或 PR 验证，因此在处理完存量 Issue / PR 并完成终版控制台界面与稳定性优化后正式归档（Archive）本仓库。
   - 感谢所有同学的 Star 与支持，鼓励大家根据自己学校的正方选课系统直接 **Fork** 本仓库进行适配和二次开发。
3. 同步更新 `README.md` 中界面说明（行内编辑、实时指标、定时按钮文案 `⏰ 设定` / `⏰ 撤回`、运行期锁定修改提示），并将原「开发与贡献」章节升级为 **🍴 Fork 与各校选课系统二次开发指南**（列出课程头匹配、教学班字段提取、容量判断、选退课按钮/弹窗匹配、列表刷新 5 大核心适配函数定位表及本地 `node --test` 自测命令），清理引导向已归档上游仓库新建 Issue / PR 的过时表述。

- [ ] **Step 2: 执行全量回归测试与 Git 补丁格式校验**

Run:
```bash
node --check courseGrabber.js && node --test tests/courseGrabber-selected-courses.test.mjs tests/ui-control-panel-contract.test.cjs && git diff --check
```
Expected: 全部命令退出码 0，18/18 测试通过，无空白或格式错误。
