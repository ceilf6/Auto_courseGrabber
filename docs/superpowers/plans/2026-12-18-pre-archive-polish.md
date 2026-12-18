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
     - `appendChild`、`removeChild`、`firstChild`、`lastChild`、`getAttribute`、`setAttribute`、`classList`（`add`/`remove`/`toggle`/`contains`）、`matches`、`closest`、`querySelector`、`querySelectorAll`（**必须先按顶层逗号 `,` 拆分并集选择器组、按文档树前序合并去重**，完整支持 `'button, a, input[type="button"]'`、`'.jxbmc, td.jxbmc'`、`'.full, td.full'`、`'.outer_xkxx_list, [id^="right_"]'`、`'li.list-group-item, table tbody tr, tr'`、`'.modal, .bootbox, [role="dialog"]'`、`table tbody tr.body_tr`、`button[onclick*="search"]`、`input[name="right_kchid"]`、`[onclick]` 及 `"*"`）。
   - 提供 `mountTeachingClassRow({ courseCode, className, teacher, timeInfo, capacity })`（构造 `table > tbody > tr.body_tr`）与 `mountSelectedCourseRow({ courseCode, courseName })`（构造 `div#right_${courseCode}.outer_xkxx_list > ul#right_ul_${courseCode} > (input[name="right_kchid"][value="${courseCode}"] + li.list-group-item > button[onclick="cancelCourseZzxk()"]("退选"))` 及 `div.bootbox[role="dialog"]("你是否退选") > button[data-bb-handler="ok"]("确定")`）两个标准正方 DOM 辅助函数。
   - 默认在 `document.body` 挂载搜索按钮 `searchBtn`（`<button onclick="searchCourses()">查询</button>`），供断言 `searchBtn.clicked === true`。
   - 注入 `console: { log() {}, warn() {}, error() {}, table() {} }`、`window.getComputedStyle`、以及同时挂在 VM 全局与 `window` 上的 `alert`（记录 `alerts` 数组）、`confirm`（默认返回 `true`）、`prompt`（统计 `promptCalls` 并返回 `null`）、`Notification` 桩。
3. **逐回调冲刷 Promise 微任务的异步假时钟 `async advanceTime(ms)`**：
   - 维护 `nowMs = Date.parse("2026-12-18T12:00:00Z")`、`FakeDate` 与定时器任务队列。
   - `async function advanceTime(ms)` 按到期时间 `dueAt <= targetMs` 逐个取出最早到期的 `setTimeout` / `setInterval` 任务，将 `nowMs` 拨至 `task.dueAt`，执行任务回调，并**在每个定时器回调执行后立即执行 `await Promise.resolve(); await Promise.resolve();` 排空微任务队列**，使 `dropCourse(...).then(...)` 中新注册的 `setTimeout(..., 1500)` 精确落在 `t = 2300 + 1500 = 3800ms`，与真实浏览器事件循环完全一致。

在此夹具上新增 6 项 `async` 回归测试：
1. **真实多轮空轮询零增长滑窗折叠、`searchBtn.click()` 刷新验证与清空**：
   - 面板添加两门课后调用 `window.grab.start()`，执行 `await advanceTime(3500)` 驱动多轮轮询并触发第 3 轮 `refreshCourseList()`，先断言 `searchBtn.clicked === true`（证明刷新链路真实跑通未进 catch），记录此时 `baselineCount = logArea.children.length`。
   - 再执行 `await advanceTime(4000)` 跑完后续多轮交替轮询与新一轮刷新，断言：（a）`logArea.children.length === baselineCount`（严格零增长）；（b）无任何匹配 `/第 \d+ 次尝试抢课/` 的心跳行，且两门课轮询行与刷新行均出现 `×2` 及以上计数；（c）调用 `window.log("外部单次日志", "info")` 严格只新增 `1` 个节点；（d）点击 `mustGet(document, "cg-clear-log-btn")` 后 `logArea.children.length === 0`。
2. **真实冲突链路 + 课程卡片长短敏感词 + `grab.status()` 全面板零自污染与 6 级徽章优先级**：
   - 调用 `mountTeachingClassRow({ courseCode: "23306047", className: "计算机控制-0001" })` 挂载教学班表格，并挂载临时宿主冲突节点（文本 `"所选教学班的上课时间与其他教学班有冲突"`）。
   - 添加第 1 门课 `"23306047"`（**不配过滤器**，确保真实进入选课点击）与第 2 门课 `"时间冲突专题 & <测试>"`（在 `#cg-time-filter` 填入 `"时间有冲突,上课时间与其他教学班有冲突"`，无对应教学班），并调用 `window.log("上课时间与其他教学班有冲突", "warning")` 验证长句日志脱敏，启动 `window.grab.start()`：
     - `await advanceTime(600)`：断言 `selectBtn.clicked === true`，`t=500ms` 命中宿主冲突写入 `state.conflicted`；调用 `window.grab.status()` 输出脱敏冲突统计；移除临时宿主冲突节点。
     - `await advanceTime(1600)`（至 `t=2200ms`，跨越第 2 轮冲突移出与微任务/周期状态刷新）：断言 `mustGet(document, "cg-course-state-0").textContent === "排课受阻"`；调用 `window.grab.stop()` 后，第 1 门课仍保留 `"排课受阻"`，未冲突的第 2 门课复位为 `"待启动"`。
     - 断言 `#cg-log-area` 含脱敏后的 `"时间冲\u200B突教学班: 1个"`，且遍历 `document.querySelectorAll("*")` 全部节点，零节点命中 `"时间冲突"` / `"时间有冲突"` / `"上课时间与其他教学班有冲突"` / `"所选教学班的上课时间与其他教学班有冲突"`；`#courseGrabberUI` 内全部 `<button>` 零节点包含 8 个宿主敏感按钮词。
3. **控制台启停即时同步、运行期控制台增删卡片对齐与停机派生指标复位**：
   - 添加 `"C1"`、`"C2"` 后调用 `window.grab.start()`，立即断言 `startBtn.disabled === true`、`stopBtn.disabled === false`、`#cg-metric-active.textContent === "2"`、`#cg-course-state-0.textContent === "监控中"`。
   - 运行期调用 `window.grab.removeCourse("C1")`，断言列表立即重绘为 1 张卡片 `"C2"` 且 `#cg-course-state-0` 对应 `"C2"` 的 `"监控中"`。
   - 调用 `window.grab.stop()`，断言立即同步 `startBtn.disabled === false`、`stopBtn.disabled === true`、`#cg-metric-active.textContent === "0"`，且 `"C2"` 徽章由 `"监控中"` 复位为 `"待启动"`。
4. **HTML 转义、表单原值无零宽污染、每秒刷新不丢输入与外部篡改防写串/防错删**：
   - 待机态添加 `"A_<数据结构>"`（附时间过滤 `"冲突测试"`）、`"B_23286514"`、`"C_23306050"` 三门课，断言 `#cg-course-list.innerHTML` 安全转义 `&lt;数据结构&gt;` 且可见过滤词已零宽脱敏；打开 `window.editCourseUI(0)` 仅修改优先级为 `5` 并保存，断言 `window.grab.config.getCourses()[0].timeFilter[0] === "冲突测试"`（逐字符保持原始值，绝未混入 `\u200B`）。
   - 调用 `window.editCourseUI(1)` 编辑 `"B_23286514"`，断言 `promptCalls === 0`，修改 `#cg-edit-priority-1` 与 `#cg-edit-time-1` 后执行 `await advanceTime(3000)` 触发 3 次状态刷新，断言未保存输入值不变；调用 `window.saveCourseEditUI(1)` 保存生效。
   - **静默索引前移防写串**：再次打开 `window.editCourseUI(1)`，通过不发日志的原地静默变更 `window.grab.config.getCourses().splice(0, 1)` 删除首课使原第 2 门课前移至索引 `0`，在下一次 1s 刷新前立即调用 `window.saveCourseEditUI(1)`，断言过期保存被快照校验拒绝，`[1]`（`"C_23306050"`）配置未被污染。
   - **静默删中间课防错删相邻课 & `setCourses` 同步退出编辑**：恢复 3 门课 `[A, B, C]`，打开 `window.editCourseUI(0)` 编辑 `A`，通过静默变更 `window.grab.config.getCourses().splice(1, 1)` 删除 `B`，在刷新前立即调用 `window.removeCourseUI(1)`，断言被整表快照校验安全拦截并重绘列表，`C` 绝不会被错删；再重新打开 `window.editCourseUI(0)` 后调用 `window.grab.config.setCourses([A])`，断言里程碑钩子立即同步退出编辑态并重绘列表为 1 张卡片。
5. **换课全链路、重叠退选失败、`grab.debug()` 干扰与缺选课确认按钮下的分段单调有界收尾锁**：
   - **(5a) 完整换课 + 缺选课确认按钮不死锁 + `grab.debug` 不误清**：使用 `mountSelectedCourseRow({ courseCode: "23306047" })` 与 `mountTeachingClassRow({ courseCode: "23286514" })`（故意不提供选课确认按钮），添加目标课 `"23286514"`（`replaceCode: "23306047"`）。`t=0` 启动抢课（断言 `dropBtn.clicked === true`），`t=100` 调用 `window.grab.stop()`；`await advanceTime(750)`（`t=850`，断言 `dropConfirmBtn.clicked === true`，移除退选弹窗）；`await advanceTime(3000)`（`t=3850`，断言 `selectBtn.clicked === true`，分段续期顺延至 `t=8800`）；调用 `window.grab.debug("23286514")` 并推进至 `t=6000`，断言仍锁定；再推进至 `t=9100`，断言按时自动解锁（`#cg-add-course.disabled === false`），调用 `window.removeCourseUI(0)` 成功删除。
   - **(5b) 跨轮重叠退选第二轮失败不提前清锁**：使用 `mountSelectedCourseRow` 构造换课夹具，`t=0` 启动，`t=850` 点退选确认并移除 `#right_23306047`，`t=1050` 第 2 轮退选失败，`t=1100` 调用 `window.grab.stop()`：断言锁未被第 2 轮失败清除，第 1 轮仍在 `t=3800` 点选课续期并在 `t=9100` 正常解锁。
   - **(5c) 定时等待期可观测锁定**：设置未来定时开抢后，通过可观测行为断言 `mustGet(document, "cg-add-course").disabled === true` 且调用 `window.removeCourseUI(0)` 被拦截（课程数仍为 1）；点击撤回定时后立即恢复 `disabled === false`。
6. **定时开抢倒计时归零后 `#cg-schedule-btn` 事件复位可重设（本地时区无关构造）**：
   - 使用基于 `new FakeDate(targetMs)` 本地时间字段（`getFullYear`/`getMonth`/`getDate`/`getHours`/`getMinutes`/`getSeconds` 补零拼接 `YYYY-MM-DDTHH:mm:ss`）构造 `#cg-schedule-time.value`（确保任意时区机器下 `new Date(val) - now === 5000ms`），点击 `mustGet(document, "cg-schedule-btn")` 断言文案变为 `"⏰ 撤回"`；`await advanceTime(5500)` 自动触发开抢后调用 `window.grab.stop()`，再次填入新的本地时间（`now + 8000ms`）点击 `#cg-schedule-btn`，断言成功重新进入倒计时（`#cg-timer-display.style.display === "block"`）。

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

1. `escapeHtml(value)`、`sanitizeUITextForHostDOM(text)`（统一将 `/冲突/g` 替换为 `"冲\u200B突"`，一次覆盖全部 4 条短词与长句检测提示）与 `safeUIHtml(value) = escapeHtml(sanitizeUITextForHostDOM(value))`（用于可见文本；行内编辑 `<input>` 的 `value` 仅用 `escapeHtml(rawVal)`，绝不向业务配置混入 `\u200B`）。
2. 分段单调有界在途冷却锁：
   ```javascript
   let uiMutationCooldownUntil = 0;
   function isCourseMutationLocked() {
     return Boolean(isRunning || isScheduled || Date.now() < uiMutationCooldownUntil);
   }
   ```
   在 `uiLogHook(type, message, courseCode)` 入口按各阶段日志单调续期：
   - 换课退选起点（`"🔄 检测到需要替换课程 "`）或点击退选（`"找到退选按钮，正在点击..."`）：`Math.max(uiMutationCooldownUntil, Date.now() + 4200)`；
   - 点击退选确认（`"正在点击确定按钮..."`）或退选成功（`"✅ 退选成功，立即选择新课程"`）：`Math.max(uiMutationCooldownUntil, Date.now() + 4000)`；
   - 选课点击起点（`"找到选课元素，正在点击..."`）或点击选课确认（`"已点击确认按钮"`）：`Math.max(uiMutationCooldownUntil, Date.now() + 5000)`；
   - 当捕获 `"🛑 所有教学班都存在时间冲突"` 时，追加 `Promise.resolve().then(updateStatusDisplay)` 微任务补同步（等待紧随其后的 `activeCourses.delete` 执行后刷新徽章）。
3. 滑窗按签名折叠日志引擎与 `interceptLogs()` 归一：
   - `interceptLogs()` 绑定 `uiLogHook` 并令 `window.log = log;`（纯别名，无二次 `addUILog`）。
   - 过滤 `/^第 \d+ 次尝试抢课(?:\s|$)/` 心跳行，以及以 `"🔍 过滤器检查 -"` 或 `"   "`（三空格缩进过滤子行）开头的冗余行；其余日志经 `addUILog` 走 `sanitizeUITextForHostDOM()`、里程碑分代 `uiLogEpoch` 与同代最近 30 条 `(type, safeMessage)` 签名就地折叠（`×N`）；当命中启停/定时/控制台课程变更里程碑时立即同步调用 `updateStatusDisplay()`。

- [ ] **Step 3: 升级深海战术控制台 v2.4 样式、6 级徽章优先级、全表快照行内编辑器与定时复位**

1. **CSS 与布局（`createUI`）**：
   - `#courseGrabberUI` 保留全部既有 CSS 变量与必需 ID，新增 `color-scheme: dark;`、`font-variant-numeric: tabular-nums;` 与宿主 Bootstrap 3 隔离规则；头部含 `#cg-minimized-text` 胶囊摘要；状态区含 `#cg-status-text` 与 `#cg-metric-attempts`、`#cg-metric-active`、`#cg-metric-selected`；添加区采用双列微标签网格 + `<details class="cg-advanced-details" id="cg-advanced-filters">` + `#cg-add-course`（`+ 添加课程`）；列表区每张卡片含 `#cg-course-state-${index}`；定时区 `#cg-schedule-time` 带 `step="1"`，`#cg-schedule-btn` 文案为 `⏰ 设定` / `⏰ 撤回`；日志区带 `#cg-clear-log-btn`（`🧹 清空`）；底部固定 `.cg-footer` 放置 `#cg-start-btn`、`#cg-stop-btn`、`#cg-status-btn`、`#cg-debug-btn`。所有面板文本均确保经 `safeUIHtml` / `sanitizeUITextForHostDOM` 处理且按钮不含 8 个宿主敏感词。
2. **6 级徽章、全表快照校验行内编辑与定时复位**：
   - `getCourseBadgeInfo(course)` 按设计 §2.2 规定的 6 级严格顺序返回 `已选上` > `失败停用` > `排课受阻` > `抢课中`（仅 `isRunning`） > `监控中`（仅 `isRunning`） > `待启动`。
   - `updateCourseList()` 可见文本使用 `safeUIHtml(...)`，行内编辑 `<input>` 的 `value` 使用原始值 `escapeHtml(...)`（零 `\u200B`），更新 `lastRenderedCoursesSig = serializeCourseList(TARGET_COURSES)`；当 `editingCourseIndex !== null` 时，其余所有非编辑卡片的编辑/删除按钮均设为 `disabled`。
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
