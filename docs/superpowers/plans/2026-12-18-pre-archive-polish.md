# 归档前终版界面优化与文档收官 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在严格保持既有自动选课核心逻辑、DOM ID 合约、旧 VM 桩与 `window.grab` 接口零破坏的前提下，完成控制面板视觉与交互体验升级、修复 UI 绑定层既有缺陷（含全面板宿主扫描零宽脱敏、有界单调在途收尾锁、明确 6 级徽章优先级与全表一致性行内编辑）、补齐回归测试，并更新大四毕业归档版 `README.md` 与 Fork 二次开发指南。

**Architecture:** 维持 `courseGrabber.js` 单文件零依赖架构。核心选课与启停函数（含 `startGrabbing`、`stopGrabbing`、`checkTimeConflictWarning`、`selectTeachingClass`、`dropCourse` 等）保持字节级只读不动；非 UI 区仅允许两处最小改动：（1）`log()` 末尾追加 `try/catch` 包裹的 `uiLogHook` 回调；（2）`attemptGrabSingleCourse` 换课分支移除紧贴 `log()` 的 3 处重复手工 `addUILog` 调用。所有视觉升级、全面板 `safeUIHtml` / `sanitizeUITextForHostDOM` 脱敏、`interceptLogs` 纯别名归一、滑窗签名日志折叠、6 级状态徽章就地更新、单调有界在途冷却锁 `uiMutationCooldownUntil`、整表快照校验行内编辑器及定时按钮复位全部收敛于 `// ========== UI界面 ==========` 模块内。

**Tech Stack:** 原生 JavaScript (ES6+)、CSS Variables (`color-scheme: dark`)、Node.js `node:test` + `node:vm`、Playwright + Chrome 本地离线隔离夹具验证。

---

## 文件结构与职责边界

- Modify: `courseGrabber.js`
  - 第 1 行：将 `（持续维护、更新中）` 更新为 `（已归档，欢迎 Fork 二次开发）`。
  - 全局状态区与 `log()`（约 154、344–372 行）：声明 `let uiLogHook = null;`，在 `log()` 完成 `console.log` 后安全调用 `uiLogHook(type, message, courseCode)`。
  - `attemptGrabSingleCourse()` 换课分支（约 1712–1716、1726–1727、1735–1736 行）：仅移除紧跟 `log()` 的 3 处重复 `addUILog && addUILog(...)`，其余核心函数（含 `startGrabbing` 的 `needsFiltering` IIFE）一字不改。
  - `// ========== UI界面 ==========` 区域（约 2328–3322 行）：
    - `interceptLogs()` 改为注册 `uiLogHook` 并令 `window.log = log`（纯别名，不再二次调用 `addUILog`）。
    - 实现 `escapeHtml`、`sanitizeUITextForHostDOM`、`safeUIHtml(v) = escapeHtml(sanitizeUITextForHostDOM(v))`（覆盖日志、卡片课程名/过滤词/替换课程号、徽章、最小化摘要与说明文案）。
    - 实现单调有界在途收尾时间戳 `uiMutationCooldownUntil`（换课退选起点 `+4200ms`，选课点击起点 `+5000ms`，不做提前清除、不读无上界 `state.selecting`，严格有界防死锁防重叠误清）。
    - 实现 6 级卡片徽章派生函数 `getCourseBadgeInfo(course)`、整表快照一致性校验行内编辑器（编辑期间禁用其余卡片动作按钮，任何动作入口核对 `lastRenderedCoursesSig`）、深海战术控制台 v2.4 样式与底部常驻主控坞布局、滑窗按签名去重日志面板（心跳正则 `/^第 \d+ 次尝试抢课(?:\s|$)/`），以及定时按钮事件复位与 `cg-timer-pulse` 动画修复（同时移除定时分支原 3198、3215、3276 行紧邻 `log()` 的 3 处重复 `addUILog`）。
- Modify: `tests/ui-control-panel-contract.test.cjs`
  - 原封不动保留既有 `createDocument()` 与前 3 条合约测试；新增含 `element.click()`、`innerHTML` getter/完整清理、`table > tbody > tr.body_tr` 教学班构造器与逐任务微任务冲刷 `async advanceTime(ms)` 的 `createInteractiveHarness()` 及 6 条异步行为回归测试。
- Modify: `README.md`
  - 顶部新增归档徽章与 **📌 仓库归档说明**，更新界面与操作说明，并将原贡献章节升级为 **🍴 Fork 与各校选课系统二次开发指南**。

---

### Task 1: 构建带微任务冲刷与 `click()` 契约的 VM 夹具及失败回归测试（TDD Red）

**Files:**
- Modify: `tests/ui-control-panel-contract.test.cjs`
- Test: `tests/ui-control-panel-contract.test.cjs`

- [ ] **Step 1: 在保留原有 3 项测试与旧桩不动的前提下，于 `tests/ui-control-panel-contract.test.cjs` 末尾追加 `createInteractiveHarness()`、`mustGet()` 与 6 项回归测试**

`createInteractiveHarness()` 必须显式满足以下完整契约，保证 Red 阶段每条测试都真实跑通核心刷新/选课/退选分支并以业务 **`AssertionError`** 失败：
1. **防空指针读取器 `mustGet(document, id)`**：先执行 `assert.ok(el, "Expected #" + id)` 再返回节点。
2. **完整节点与选择器桩（含 `click()`、`innerHTML` getter/完整重置与 `table > tbody > tr.body_tr` 构造器）**：
   - 每个伪造节点实现：
     - `click()`：置 `this.clicked = true; this.clickCount = (this.clickCount || 0) + 1;`；仅当 `typeof this.onclick === "function"` 时调用 `this.onclick({ target: this, preventDefault() {}, stopPropagation() {} })`（绝不 `eval` 字符串型 `attrs.onclick`，从而让 `onclick="searchCourses()"` / `onclick="chooseCourseZzxk(...)"` 既能安全命中 `[onclick]` 属性选择器又不会因未定义宿主全局函数抛错）。
     - `innerHTML` getter 与 setter：getter 返回 `this._innerHTML || ""`；setter **每次赋值（无论空串或非空 HTML）均先递归从 `elements` 映射表注销当前全部旧子孙 ID 并重置 `this.children = []`**，随后解析 HTML 中的带 `id` 或表单/按钮/文本容器子节点挂入 `this.children`（建立 `parentElement` 链并提取按钮文本与属性），确保列表重绘后 `getElementById("cg-course-state-0")` 永远指向最新节点。
     - `textContent` getter/setter：叶子节点返回自身文本，容器节点递归拼接自身去标签文本与全部 `children` 的 `textContent`，精确还原 `document.body.textContent` 祖先文本聚合。
     - `appendChild`、`removeChild`、`firstChild`、`lastChild`、`getAttribute`、`setAttribute`、`classList`（`add`/`remove`/`toggle`/`contains`）、`matches`、`closest`、`querySelector`、`querySelectorAll`（支持后代选择器如 `table tbody tr.body_tr`、`table tbody tr`、类选择器 `.panel-heading.kc_head`、属性选择器 `button[onclick*="search"]`、`input[name="right_kchid"]`、`[id^="right_"]`、`[role="dialog"]`、`[onclick]` 及 `"*"`；未知选择器安全返回 `[]` / `null`）。
   - 提供 `mountTeachingClassRow({ courseCode, className, teacher, timeInfo, capacity })` 辅助函数：严格按 `table > tbody > tr.body_tr` 层级构造含 `td.kch_id`、`td.jxbmc`、`td.jsxmzc`、`td.sksj`、`td.rsxx` 及 `<button onclick="chooseCourseZzxk()">选课</button>` 的标准正方教学班表格并挂入 `document.body`，返回 `{ table, row, selectBtn }`。
   - 默认在 `document.body` 挂载搜索按钮 `searchBtn`（`<button onclick="searchCourses()">查询</button>`），供断言 `searchBtn.clicked === true`。
   - 注入 `console: { log() {}, warn() {}, error() {}, table() {} }`、`window.getComputedStyle`、以及同时挂在 VM 全局与 `window` 上的 `alert`（记录 `alerts` 数组）、`confirm`（默认返回 `true`）、`prompt`（统计 `promptCalls` 并返回 `null`）、`Notification` 桩。
3. **逐回调冲刷 Promise 微任务的异步假时钟 `async advanceTime(ms)`**：
   - 维护 `nowMs = Date.parse("2026-12-18T12:00:00Z")`、`FakeDate` 与定时器任务队列。
   - `async function advanceTime(ms)` 按到期时间 `dueAt <= targetMs` 逐个取出最早到期的 `setTimeout` / `setInterval` 任务，将 `nowMs` 拨至 `task.dueAt`，执行任务回调，并**在每个定时器回调执行后立即执行 `await Promise.resolve(); await Promise.resolve();` 排空微任务队列**，使 `dropCourse(...).then(...)` 中新注册的 `setTimeout(..., 1500)` 精确落在 `t = 2300 + 1500 = 3800ms`，与真实浏览器事件循环完全一致。

在此夹具上新增 6 项 `async` 回归测试：
1. **真实多轮空轮询零增长滑窗折叠、`searchBtn.click()` 刷新验证与清空**：
   - 面板添加两门课后调用 `window.grab.start()`，执行 `await advanceTime(3500)` 驱动多轮轮询并触发第 3 轮 `refreshCourseList()`，先断言 `searchBtn.clicked === true`（证明刷新链路真实跑通未进 catch），记录此时 `baselineCount = logArea.children.length`。
   - 再执行 `await advanceTime(4000)` 跑完后续多轮交替轮询与新一轮刷新，断言：（a）`logArea.children.length === baselineCount`（严格零增长）；（b）无任何匹配 `/第 \d+ 次尝试抢课/` 的心跳行，且两门课轮询行与刷新行均出现 `×2` 及以上计数；（c）调用 `window.log("外部单次日志", "info")` 严格只新增 `1` 个节点；（d）点击 `mustGet(document, "cg-clear-log-btn")` 后 `logArea.children.length === 0`。
2. **真实冲突链路 + 课程卡片用户输入 + `grab.status()` 全面板零自污染与 6 级徽章诊断保留**：
   - 调用 `mountTeachingClassRow({ courseCode: "23306047", className: "计算机控制-0001" })` 挂载教学班表格，并挂载临时宿主冲突节点（文本 `"所选教学班的上课时间与其他教学班有冲突"`）。
   - 添加第 1 门课 `"23306047"`（附过滤词 `"时间有冲突"`）与第 2 门课 `"时间冲突专题 & <测试>"`（优先级 2），启动 `window.grab.start()`：
     - `await advanceTime(600)`：断言 `selectBtn.clicked === true`（选课点击真实执行），`t=500ms` 命中宿主冲突写入 `state.conflicted` 并输出内部冲突日志；此时调用 `window.grab.status()` 输出脱敏冲突统计；随后从 DOM 移除临时宿主冲突节点。
     - `await advanceTime(600)`（至 `t=1200ms`）：第 2 轮轮询发现 `"23306047"` 全部教学班冲突将其移出 `activeCourses`，断言 `mustGet(document, "cg-course-state-0").textContent === "排课受阻"`（即使随后停机也保留该诊断徽章，而未冲突的第 2 门课在手动 `window.grab.stop()` 后徽章恢复为 `"待启动"`）。
     - 断言 `#cg-log-area` 含脱敏后的 `"时间\u200B冲突教学班: 1个"`，且遍历 `document.querySelectorAll("*")` 全部节点（含卡片课程名、过滤词、日志、徽章与 `document.body`），零节点命中 `"时间冲突"` / `"时间有冲突"` / `"上课时间与其他教学班有冲突"`；`#courseGrabberUI` 内全部 `<button>` 零节点包含 `"确定"` / `"确认"` / `"提交"` / `"OK"` / `"取消"` / `"关闭"` / `"选课"` / `"退选"`。
3. **控制台启停即时同步、运行期控制台增删卡片对齐与停机派生指标复位**：
   - 添加 `"C1"`、`"C2"` 后调用 `window.grab.start()`，立即断言 `startBtn.disabled === true`、`stopBtn.disabled === false`、`#cg-metric-active.textContent === "2"`、`#cg-course-state-0.textContent === "监控中"`。
   - 运行期调用 `window.grab.removeCourse("C1")`，断言列表立即重绘为 1 张卡片 `"C2"` 且 `#cg-course-state-0` 对应 `"C2"` 的 `"监控中"`。
   - 调用 `window.grab.stop()`，断言立即同步 `startBtn.disabled === false`、`stopBtn.disabled === true`、`#cg-metric-active.textContent === "0"`，且 `"C2"` 徽章由 `"监控中"` 复位为 `"待启动"`。
4. **HTML 转义、无 `prompt` 行内编辑、每秒刷新不丢输入与整表外部篡改防写串/防错删**：
   - 待机态添加 `"A_<数据结构>"`、`"B_23286514"`、`"C_23306050"` 三门课，断言 `#cg-course-list.innerHTML` 安全转义 `&lt;数据结构&gt;`。
   - 调用 `window.editCourseUI(1)` 编辑 `"B_23286514"`，断言 `promptCalls === 0`，修改 `#cg-edit-priority-1` 与 `#cg-edit-time-1` 后执行 `await advanceTime(3000)` 触发 3 次状态刷新，断言未保存输入值不变；调用 `window.saveCourseEditUI(1)` 保存生效。
   - **索引前移防写串**：再次打开 `window.editCourseUI(1)`，通过 `const next = window.grab.config.getCourses().slice(1); window.grab.config.setCourses(next);` 删除首课使原第 2 门课前移至索引 `0`（显式断言 `window.grab.config.getCourses().length === 2` 且 `[0].code === "B_23286514"`），随后调用 `window.saveCourseEditUI(1)`，断言过期保存被拒绝，`[1]`（`"C_23306050"`）配置未被污染。
   - **编辑首课时外部删中间课防错删相邻课**：恢复 3 门课 `[A, B, C]`，打开 `window.editCourseUI(0)` 编辑 `A`（断言此时其余卡片按钮处于 `disabled` 状态），外部执行 `window.grab.config.setCourses([A, C])` 删除 `B`，断言调用 `window.removeCourseUI(1)` 被整表快照校验安全拦截并重绘列表，`C` 绝不会被错删。
5. **换课全链路、重叠退选失败、`grab.debug()` 干扰与缺选课确认按钮下的有界单调收尾锁**：
   - **(5a) 完整换课 + 缺选课确认按钮不死锁 + `grab.debug` 不误清**：挂载右侧已选替换课 `#right_23306047`（含 `"退选"` 按钮）+ 退选确认弹窗（含 `"你是否退选"` 与 `"确定"` 按钮 `dropConfirmBtn`）+ 目标课 `"23286514"`（配置 `replaceCode: "23306047"`）的 `mountTeachingClassRow`（故意不提供选课确认按钮，令核心 `state.selecting` 置 `true` 后永不复位）。`t=0` 启动抢课（断言 `dropBtn.clicked === true`），`t=100` 调用 `window.grab.stop()`；`await advanceTime(750)`（`t=850`，断言 `dropConfirmBtn.clicked === true`，移除退选弹窗以免干扰选课阶段）；`await advanceTime(3000)`（`t=3850`，断言 `selectBtn.clicked === true`，选课点击已触发并将保护锁顺延至 `t=8800`）；此时调用 `window.grab.debug("23286514")` 并推进至 `t=6000`（`await advanceTime(2150)`），断言面板**仍处于锁定状态**（`editCourseUI(0)` / `removeCourseUI(0)` 被拦截）；再推进 `await advanceTime(3100)` 至 `t=9100`（`> 8800`），断言尽管核心 `state.selecting` 仍为 `true`，有界冷却锁已**按时自动解除**（`#cg-add-course.disabled === false`），调用 `window.removeCourseUI(0)` 成功删除课程！
   - **(5b) 跨轮重叠退选第二轮失败不提前清锁**：重新构造上述换课夹具，`t=0` 启动（第 1 轮点退选，锁至 `4200`）；推进至 `t=850` 点退选确认并从 DOM 移除 `#right_23306047`；推进至 `t=1050`（第 2 轮尝试退选因已移除立即失败输出 `"退选失败"`），在 `t=1100` 调用 `window.grab.stop()`：断言锁**未被第 2 轮失败清除**（`#cg-add-course.disabled === true` 且 `removeCourseUI(0)` 被拦截），第 1 轮仍在 `t=3800` 点选课顺延至 `8800`，并在 `t=9100` 正常解锁。
   - **(5c) 定时等待期锁定**：设置未来定时开抢后断言 `isCourseMutationLocked()` 生效，撤回定时后立即解锁。
6. **定时开抢倒计时归零后 `#cg-schedule-btn` 事件复位可重设**：
   - 空教学班页面添加课程后设定 5 秒后开抢并点击 `mustGet(document, "cg-schedule-btn")`，断言按钮文案变为 `"⏰ 撤回"`；`await advanceTime(5500)` 自动触发开抢后调用 `window.grab.stop()`，填入新的未来时间再次点击 `#cg-schedule-btn`，断言成功重新进入倒计时（`#cg-timer-display.style.display === "block"`）。

- [ ] **Step 2: 运行测试套件，确认旧 12 项全绿、新 6 项全部以 `AssertionError` 失败**

Run:
```bash
node --test tests/courseGrabber-selected-courses.test.mjs tests/ui-control-panel-contract.test.cjs
```
Expected: 既有 12 项测试全部 PASS；新增 6 项测试全部以 `AssertionError` FAIL（零 `ReferenceError` / `TypeError`）。

---

### Task 2: 实现日志桥接、全面板防污染 UI 系统、有界单调收尾锁、行内编辑与定时修复

**Files:**
- Modify: `courseGrabber.js`
- Test: `tests/courseGrabber-selected-courses.test.mjs`, `tests/ui-control-panel-contract.test.cjs`

- [ ] **Step 1: 接入最小 `uiLogHook` 并移除换课分支 3 处重复手工 `addUILog`（核心函数其余代码零改动）**

1. 在 `courseGrabber.js` 全局状态区（约第 154 行后）新增 `let uiLogHook = null;`。
2. 在 `log()`（约第 371 行 `switch` 结束后）追加 `if (typeof uiLogHook === "function") { try { uiLogHook(type, message, courseCode); } catch (e) {} }`。
3. 在 `attemptGrabSingleCourse()` 换课分支（原第 1712–1716、1726–1727、1735–1736 行）删除紧跟在 `log(...)` 下方的 3 处 `addUILog && addUILog(...)`；`startGrabbing()` 等其余核心函数保持一字不改。

- [ ] **Step 2: 在 `// ========== UI界面 ==========` 区域实现全面板脱敏、单调有界收尾锁、`interceptLogs` 归一与滑窗日志引擎**

1. `escapeHtml(value)`、`sanitizeUITextForHostDOM(text)`（将 `"时间有冲突"` → `"时间\u200B有冲突"`、`"时间冲突"` → `"时间\u200B冲突"`）与 `safeUIHtml(value) = escapeHtml(sanitizeUITextForHostDOM(value))`。
2. 单调有界在途冷却锁：
   ```javascript
   let uiMutationCooldownUntil = 0;
   function isCourseMutationLocked() {
     return Boolean(isRunning || isScheduled || Date.now() < uiMutationCooldownUntil);
   }
   ```
   在 `uiLogHook(type, message, courseCode)` 入口：
   - 若 `type === "warning" && String(message).startsWith("🔄 检测到需要替换课程 ")`：`uiMutationCooldownUntil = Math.max(uiMutationCooldownUntil, Date.now() + 4200);`
   - 若 `type === "info" && message === "找到选课元素，正在点击..."`：`uiMutationCooldownUntil = Math.max(uiMutationCooldownUntil, Date.now() + 5000);`
3. 滑窗按签名折叠日志引擎与 `interceptLogs()` 归一：
   - `interceptLogs()` 绑定 `uiLogHook` 并令 `window.log = log;`（纯别名，无二次 `addUILog`）。
   - 过滤 `/^第 \d+ 次尝试抢课(?:\s|$)/` 心跳行，以及以 `"🔍 过滤器检查 -"` 或 `"   "`（三空格缩进过滤子行）开头的冗余行；其余日志经 `addUILog` 走 `sanitizeUITextForHostDOM()`、里程碑分代 `uiLogEpoch` 与同代最近 30 条 `(type, safeMessage)` 签名就地折叠（`×N`）；当命中启停/定时/控制台课程变更里程碑时立即同步调用 `updateStatusDisplay()`。

- [ ] **Step 3: 升级深海战术控制台 v2.4 样式、6 级徽章优先级、全表快照行内编辑器与定时复位**

1. **CSS 与布局（`createUI`）**：
   - `#courseGrabberUI` 保留全部既有 CSS 变量与必需 ID，新增 `color-scheme: dark;`、`font-variant-numeric: tabular-nums;` 与宿主 Bootstrap 3 隔离规则；头部含 `#cg-minimized-text` 胶囊摘要；状态区含 `#cg-status-text` 与 `#cg-metric-attempts`、`#cg-metric-active`、`#cg-metric-selected`；添加区采用双列微标签网格 + `<details class="cg-advanced-details" id="cg-advanced-filters">` + `#cg-add-course`（`+ 添加课程`）；列表区每张卡片含 `#cg-course-state-${index}`；定时区 `#cg-schedule-time` 带 `step="1"`，`#cg-schedule-btn` 文案为 `⏰ 设定` / `⏰ 撤回`；日志区带 `#cg-clear-log-btn`（`🧹 清空`）；底部固定 `.cg-footer` 放置 `#cg-start-btn`、`#cg-stop-btn`、`#cg-status-btn`、`#cg-debug-btn`。所有面板文本均确保经 `safeUIHtml` / `sanitizeUITextForHostDOM` 处理且按钮不含 8 个宿主敏感词。
2. **6 级徽章、全表快照校验行内编辑与定时复位**：
   - `getCourseBadgeInfo(course)` 按设计 §2.2 规定的 6 级严格顺序返回 `已选上` > `排课受阻` > `失败停用` > `抢课中`（仅 `isRunning`） > `监控中`（仅 `isRunning`） > `待启动`。
   - `updateCourseList()` 使用 `safeUIHtml(...)` 渲染所有课程名、过滤词与替换课程号，更新 `lastRenderedCoursesSig = serializeCourseList(TARGET_COURSES)`；当 `editingCourseIndex !== null` 时，被编辑卡片渲染行内编辑框（`💾 保存` / `↩ 返回`），其余所有非编辑卡片的编辑/删除按钮均设为 `disabled`。
   - `window.editCourseUI(index)`、`window.saveCourseEditUI(index)`、`window.removeCourseUI(index)`：
     - 先检查 `isCourseMutationLocked()`；
     - `editCourseUI(index)` 与 `removeCourseUI(index)` 校验 `serializeCourseList(TARGET_COURSES) === lastRenderedCoursesSig`（若不一致则立即重绘列表并拒绝按过期索引操作）；打开编辑时保存 `editingTargetRef`、`editingBaseSig` 与 `editingListBaseSig`；
     - `saveCourseEditUI(index)` 与 `updateStatusDisplay()` 校验 `TARGET_COURSES[editingCourseIndex] === editingTargetRef && serializeCourse(editingTargetRef) === editingBaseSig && serializeCourseList(TARGET_COURSES) === editingListBaseSig`，任何外部篡改立即终止过期编辑、告警并重绘；
     - 非编辑态下只要 `serializeCourseList(TARGET_COURSES) !== lastRenderedCoursesSig`（不论运行或待机），`updateStatusDisplay()` 立即重绘列表；签名未变时仅就地更新 `#cg-course-state-${index}` 与按钮 `disabled`。
   - `setScheduledStart` / `cancelScheduledStart` / `updateCountdown`：抽出 `handleScheduleSubmit()` 并在归零触发与撤回时重绑 `#cg-schedule-btn.onclick`；移除原 3198、3215、3276 行重复 `addUILog`；修正最后 10 秒闪烁动画为 `"cg-timer-pulse 0.6s infinite"` 并在复位时清空 `style.animation = ""`。

- [ ] **Step 4: 运行语法检查与全部 18 项测试（TDD Green）**

Run:
```bash
node --check courseGrabber.js && node --test tests/courseGrabber-selected-courses.test.mjs tests/ui-control-panel-contract.test.cjs
```
Expected: `node --check` 零错误，全部 18 项测试 100% PASS。

---

### Task 3: 离线隔离下真实浏览器多视口与正方教务快照视觉验收

**Files:**
- Verify: `tests/ui-control-panel-fixture.html`
- Verify: `web结构/展开后页面结构/自主选课.html`

- [ ] **Step 1: 使用 Playwright + Chrome 在离线路由隔离下执行多视口自动化交互与截图验收**

1. 通过 `page.route("**/*", ...)` 仅放行本地 `file://` 静态资源，静默中止外部 `http(s)://` 请求及正方快照 `zzxkYzb.js` 的动态 XHR/POST 请求。
2. 在 `tests/ui-control-panel-fixture.html` 上断言全流程总计 0 `pageerror`、0 `console.error`，且在 `1280×800` 视口下无需滚动即可看到底部 `.cg-footer` 的「🚀 开始抢课」按钮。
3. 在 `web结构/展开后页面结构/自主选课.html` 上记录注入前宿主基线错误数，注入 `courseGrabber.js` 并完成交互验证，断言注入后新增 `pageerror === 0`、新增 `console.error === 0`，输出桌面与移动端高清截图人工复核。

---

### Task 4: 更新大四归档版 `README.md` 与脚本头注释

**Files:**
- Modify: `README.md`
- Modify: `courseGrabber.js:1`

- [ ] **Step 1: 更新 `courseGrabber.js` 首行状态注释与 `README.md` 归档说明及 Fork 二次开发指南**

1. `courseGrabber.js` 第 1 行更新为：`// 仓库地址（已归档，欢迎 Fork 二次开发）: https://github.com/ceilf6/Auto_courseGrabber`
2. `README.md` 顶部增加 `status-archived` 徽章与 **📌 仓库归档说明（Archive Notice）**（说明作者大四无法继续访问选课系统及归档原因，致谢并引导各校同学 Fork 二次开发），同步更新界面操作说明（含行内编辑、定时按钮文案及停止后最长约 9 秒在途收尾窗口的修改锁定提示）及 **🍴 Fork 与各校选课系统二次开发指南**，清理引导向已归档仓库提 Issue / PR 的旧提示。

- [ ] **Step 2: 执行全量回归测试与 Git 补丁格式校验**

Run:
```bash
node --check courseGrabber.js && node --test tests/courseGrabber-selected-courses.test.mjs tests/ui-control-panel-contract.test.cjs && git diff --check
```
Expected: 全部命令退出码 0，18/18 测试通过，无空白或格式错误。
