# 归档前终版界面优化与文档收官 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在严格保持既有自动选课核心逻辑、DOM ID 合约、旧 VM 桩与 `window.grab` 接口零破坏的前提下，完成控制面板视觉与交互体验升级、修复 UI 绑定层既有缺陷（含宿主时间冲突/弹窗按钮扫描防自污染与在途操作收尾锁）、补齐回归测试，并更新大四毕业归档版 `README.md` 与 Fork 二次开发指南。

**Architecture:** 维持 `courseGrabber.js` 单文件零依赖架构。核心选课与启停函数（含 `startGrabbing`、`stopGrabbing`、`checkTimeConflictWarning`、`selectTeachingClass`、`dropCourse` 等）保持字节级只读不动；非 UI 区仅允许两处最小改动：（1）`log()` 末尾追加 `try/catch` 包裹的 `uiLogHook` 回调；（2）`attemptGrabSingleCourse` 换课分支移除紧贴 `log()` 的 3 处重复手工 `addUILog` 调用。所有视觉升级、宿主关键词零宽脱敏、`interceptLogs` 别名归一、滑窗签名日志折叠、运行态派生指标与即时同步、在途收尾冷却锁、引用快照校验行内编辑器及定时按钮复位全部收敛于 `// ========== UI界面 ==========` 模块内。

**Tech Stack:** 原生 JavaScript (ES6+)、CSS Variables (`color-scheme: dark`)、Node.js `node:test` + `node:vm`、Playwright + Chrome 本地离线隔离夹具验证。

---

## 文件结构与职责边界

- Modify: `courseGrabber.js`
  - 第 1 行：将 `（持续维护、更新中）` 更新为 `（已归档，欢迎 Fork 二次开发）`。
  - 全局状态区与 `log()`（约 154、344–372 行）：声明 `let uiLogHook = null;`，在 `log()` 完成 `console.log` 后安全调用 `uiLogHook(type, message, courseCode)`。
  - `attemptGrabSingleCourse()` 换课分支（约 1712–1716、1726–1727、1735–1736 行）：仅移除紧跟 `log()` 的 3 处重复 `addUILog && addUILog(...)`，其余核心函数（含 `startGrabbing` 的 `needsFiltering` IIFE）一字不改。
  - `// ========== UI界面 ==========` 区域（约 2328–3322 行）：
    - `interceptLogs()` 改为注册 `uiLogHook` 并令 `window.log = log`（纯别名，不再二次调用 `addUILog`），避免 `window.log` 重复写两遍日志。
    - 实现 `escapeHtml`、`sanitizeUITextForHostDOM`、深海战术控制台 v2.4 样式与底部常驻主控坞布局、视口钳制拖拽、运行态派生指标与启停即时同步、在途选退课 5.5s 收尾冷却锁 `isCourseMutationLocked()`、跨运行态签名重绘 + 就地徽章刷新、带引用与快照一致性核验的行内课程编辑器、滑窗按签名去重日志面板（心跳正则 `/^第 \d+ 次尝试抢课(?:\s|$)/`）、以及定时按钮事件复位与 `cg-timer-pulse` 动画修复（同时移除定时分支原 3198、3215、3276 行紧邻 `log()` 的 3 处重复 `addUILog`）。
    - 面板初始化、添加课程、最小化与关闭路径不无条件调用 `setTimeout`、`document.querySelectorAll`、`removeChild` 或 `classList.add/remove`，100% 兼容旧轻量测试桩。
- Modify: `tests/ui-control-panel-contract.test.cjs`
  - 原封不动保留既有 `createDocument()` 与前 3 条合约测试；新增 `createInteractiveHarness()` + `mustGet(document, id)` 辅助函数与 6 条严密的行为回归测试。
- Modify: `README.md`
  - 顶部新增归档徽章与 **📌 仓库归档说明**（说明作者大四无法继续访问选课系统、正式归档原因与致谢），更新界面与操作说明，并将原贡献章节升级为 **🍴 Fork 与各校选课系统二次开发指南**。

---

### Task 1: 构建完整可控 VM 测试夹具与失败回归测试（TDD Red）

**Files:**
- Modify: `tests/ui-control-panel-contract.test.cjs`
- Test: `tests/ui-control-panel-contract.test.cjs`

- [ ] **Step 1: 在保留原有 3 项测试与旧桩不动的前提下，于 `tests/ui-control-panel-contract.test.cjs` 末尾追加 `createInteractiveHarness()`、`mustGet()` 与 6 项回归测试**

`createInteractiveHarness()` 与测试辅助必须满足以下精确契约，保证 Red 阶段每一项失败均为 **`AssertionError`** 而非缺桩或空指针 `TypeError` / `ReferenceError`：
1. **防空指针断言读取器 `mustGet(document, id)`**：
   ```javascript
   function mustGet(document, id) {
     const el = document.getElementById(id);
     assert.ok(el, `Expected element #${id} to exist`);
     return el;
   }
   ```
   所有新增或既有节点访问前统一通过 `mustGet(document, id)` 获取，避免尚未实现的新 ID（如 `cg-clear-log-btn`、`cg-metric-active`、`cg-edit-priority-0`）在旧代码上抛出 `TypeError: Cannot read properties of null`。
2. **完整轻量 DOM 与浏览器环境桩**：
   - 每个伪造节点维护 `tagName`、`attrs`、`parentElement`、`children`、`style`、`classList`（`add`/`remove`/`toggle`/`contains`）、`value`、`textContent`（叶子节点返回自身文本，容器节点递归聚合自身静态去标签文本与全部 `children` 的 `textContent`，精确复现真实浏览器 `document.body.textContent` 聚合行为）、`disabled`、`onclick`、`onkeydown`、`oninput`、`onmousedown`、`offsetParent`（默认非空对象）、`firstChild`、`lastChild`、`appendChild(child)`、`removeChild(child)`、`getAttribute(name)`、`setAttribute(name, val)`、`matches(sel)`、`closest(sel)`、`querySelector(sel)`、`querySelectorAll(sel)`。
   - 选择器支持 `"*"`、标签选择器（`button`、`a`、`tr`、`td` 等）、类选择器（`.panel-heading.kc_head`、`table tbody tr.body_tr` 等）、ID 选择器、属性选择器（`input[type="button"]`、`button[onclick*="search"]`、`[onclick]`、`[role="dialog"]` 等）及逗号并集选择器；**任何未命中或未知复杂选择器一律安全返回 `[]`（`querySelector` 返回 `null`），绝不抛错**。
   - `innerHTML` setter：赋 `""` 时清空 `this.children = []` 并清理旧子孙 ID 映射；赋非空 HTML 时解析其中带 `id="..."` 及 `<button>` / `<input>` / `<span>` / `<div>` 节点挂入 `this.children`（建立 `parentElement` 链并保留标签内文本与 `onclick` 属性）。
   - 默认在 `document.body` 预置一个模拟正方搜索刷新按钮 `<button onclick="searchCourses()">查询</button>`，使第 3 轮轮询触发的 `refreshCourseList()` 真实命中 `button[onclick*="search"]` 并输出 `"已触发课程列表刷新"` 日志。
   - 注入完整 `console: { log() {}, warn() {}, error() {}, table() {} }`、`window.getComputedStyle = (el) => ({ display: (el && el.style && el.style.display) || "block", visibility: (el && el.style && el.style.visibility) || "visible" })`，以及同时挂在 VM 全局与 `window` 上的 `alert`、`confirm`（默认返回 `true`）、`prompt`（统计 `promptCalls` 并返回 `null`）、`Notification` 桩。
3. **可控假时钟与定时器队列**：
   - 维护 `nowMs = Date.parse("2026-12-18T12:00:00Z")`，提供 `FakeDate`（`new FakeDate()` 基于 `nowMs`，`new FakeDate(v)` 原生解析，`FakeDate.now()` 返回 `nowMs`）及有序任务表 `setInterval` / `clearInterval` / `setTimeout` / `clearTimeout` + `advanceTime(ms)` 推进器。

在此夹具上新增 6 项回归测试：
1. **真实多轮空轮询零增长滑窗折叠与清空**：
   - 通过面板添加两门课后调用 `window.grab.start()`（立即执行第 1 轮轮询并输出 6 条启动里程碑日志 + 两门课轮询日志），推进 `advanceTime(3500)` 使第 3 轮触发 `refreshCourseList()`（输出 `"已触发课程列表刷新"`）并完成首次刷新后轮询，记录此时基线日志节点数 `baselineCount = logArea.children.length`。
   - 再继续推进 `advanceTime(4000)` 执行后续多轮空轮询（包含新一轮刷新），断言：（a）`logArea.children.length === baselineCount`（持续空轮询实现严格零节点增长！）；（b）`logArea` 内无任何匹配 `/第 \d+ 次尝试抢课/` 的心跳行，且两门课的轮询节点与刷新节点文本中均出现 `×` 重复计数（`×2` 及以上）；（c）调用 `window.log("外部日志检查", "info")` 仅新增严格 `1` 个节点（验证 `interceptLogs` 无双写）；（d）点击 `mustGet(document, "cg-clear-log-btn")` 后 `logArea.children.length === 0`。
2. **真实冲突链路 + `grab.status()` 下宿主全树扫描零自污染**：
   - 在 `document.body` 挂载一门课程的教学班模拟行 `tr.body_tr`（含 `td.kch_id` = `"23306047"`、`td.jxbmc` = `"计算机控制-0001"`、`<button onclick="choose()">选课</button>`）及一个临时宿主冲突弹窗节点（文本 `"所选教学班的上课时间与其他教学班有冲突"`）。
   - 添加课程 `"23306047"` 并启动 `window.grab.start()`，推进 `advanceTime(600)` 让 `selectTeachingClass` 真实走入 `checkTimeConflictWarning()` 分支（写入 `state.conflicted`、通过内部 `log()` 输出 `"🛑 教学班 计算机控制-0001 时间冲突！"`），再调用 `window.grab.status()`（遍历非空 `courseStates` 真实通过内部 `log()` 输出 `"  时间冲突教学班: 1个"`），移除临时宿主冲突弹窗并推进 `advanceTime(1000)` 刷新徽章。
   - 断言：（a）卡片状态徽章 `mustGet(document, "cg-course-state-0").textContent` 为 `"排课受阻"`，且 `#cg-log-area` 中确已包含脱敏后的 `"时间\u200B冲突教学班: 1个"`；（b）遍历 `document.querySelectorAll("*")` 所有元素（含 `document.body` 与 `#courseGrabberUI`），没有任何节点的 `textContent` 包含未脱敏的 `"时间冲突"`、`"时间有冲突"` 或 `"上课时间与其他教学班有冲突"`；（c）`#courseGrabberUI` 内所有 `<button>` 的 `textContent` 均不包含 `"确定"`、`"确认"`、`"提交"`、`"OK"`、`"取消"`、`"关闭"`、`"选课"`、`"退选"`。
3. **控制台启停即时同步、运行期控制台增删卡片对齐与停机派生指标**：
   - 添加两门课 `"C1"`、`"C2"` 后直接从控制台调用 `window.grab.start()`，断言无需等待 1s 即可即时同步：`mustGet(document, "cg-start-btn").disabled === true`、`mustGet(document, "cg-stop-btn").disabled === false`、`mustGet(document, "cg-metric-active").textContent === "2"`。
   - 运行期间从控制台调用 `window.grab.removeCourse("C1")`，断言卡片列表立即（或在 1s 刷新内）重绘为仅剩 `"C2"` 1 张卡片且 `#cg-course-state-0` 准确对应 `"C2"` 的 `"监控中"` 状态（无索引错位）。
   - 从控制台调用 `window.grab.stop()`，断言按钮立即恢复 `start.disabled === false`、`stop.disabled === true`，且停机态 `mustGet(document, "cg-metric-active").textContent === "0"`（同时 `window.grab.status().status.activeCourses` 保持原有非空返回契约不变）。
4. **HTML 转义、无 `prompt` 行内编辑、每秒刷新不丢输入与外部并发篡改保护**：
   - 待机态添加 `"C++ & <数据结构>"` 与 `"23286514"` 两门课，断言 `#cg-course-list.innerHTML` 含 `&lt;数据结构&gt;` 且无裸 `<数据结构>`。
   - 调用 `window.editCourseUI(1)` 编辑第 2 门课，断言 `promptCalls === 0` 且渲染出 `mustGet(document, "cg-edit-priority-1")` 等输入框；修改输入框值尚未保存时，推进 `advanceTime(3000)` 触发 3 次 `updateStatusDisplay`，断言未保存输入值保持不变；调用 `window.saveCourseEditUI(1)` 后第 2 门课优先级与过滤词更新成功。
   - 再次调用 `window.editCourseUI(1)` 打开第 2 门课编辑器并填入新替换课程号，在保存前从控制台调用 `window.grab.removeCourse("C++ & <数据结构>")` 使原索引前移，随后调用 `window.saveCourseEditUI(1)`（或触发 `updateStatusDisplay`），断言过期保存被安全拒绝，剩余课程配置未被错误覆盖。
5. **运行期、定时等待期及停止后 5.5s 在途选退课收尾窗口安全锁定**：
   - 在挂载了可选教学班与替换课程退选按钮的夹具中启动换课抢课，触发 `"🔄 检测到需要替换课程"` 进入在途退选后立即调用 `window.grab.stop()`：断言虽然 `isRunning === false`，但在 5.5s 在途收尾窗口结束前 `mustGet(document, "cg-add-course").disabled === true`，且调用 `window.editCourseUI(0)` / `window.removeCourseUI(0)` 均被安全拦截（`TARGET_COURSES` 不变）；推进 `advanceTime(6000)` 待在途窗口结束后解锁，此时调用 `window.removeCourseUI(0)` 可正常删除。同时验证定时等待期（`isScheduled === true`）同样拦截增删改。
6. **定时开抢倒计时归零后 `#cg-schedule-btn` 事件复位可重设**：
   - 添加课程后填入 5 秒后时间并点击 `mustGet(document, "cg-schedule-btn")`，断言按钮文案变为 `"⏰ 撤回"` 且倒计时显示；推进 `advanceTime(5500)` 自动触发开抢后调用 `window.grab.stop()`（无在途点击时立即回到待机），再次填入新的未来时间并点击 `#cg-schedule-btn`，断言重新成功进入定时倒计时（`mustGet(document, "cg-timer-display").style.display === "block"`），证明 `onclick` 已正确重绑回 `handleScheduleSubmit`。

- [ ] **Step 2: 运行测试套件，确认旧 12 项全绿、新 6 项全部以 `AssertionError` 失败**

Run:
```bash
node --test tests/courseGrabber-selected-courses.test.mjs tests/ui-control-panel-contract.test.cjs
```
Expected: 既有 12 项测试全部 PASS；新增 6 项测试全部以 `AssertionError` FAIL（零 `ReferenceError` / `TypeError`）。

---

### Task 2: 实现日志桥接、防宿主污染 UI 系统、在途冷却锁、行内编辑与定时修复

**Files:**
- Modify: `courseGrabber.js`
- Test: `tests/courseGrabber-selected-courses.test.mjs`, `tests/ui-control-panel-contract.test.cjs`

- [ ] **Step 1: 接入最小 `uiLogHook` 并移除换课分支 3 处重复手工 `addUILog`（核心函数其余代码零改动）**

1. 在 `courseGrabber.js` 全局状态区（约第 154 行后）新增：
   ```javascript
   let uiLogHook = null; // UI 日志与状态桥接回调（仅面板初始化后注入）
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

- [ ] **Step 2: 在 `// ========== UI界面 ==========` 区域实现转义、脱敏、在途跟踪、`interceptLogs` 归一与滑窗日志引擎**

在 `createUI()` 上方（`// ========== UI界面 ==========` 区域内）实现：
1. `escapeHtml(value)` 与 `sanitizeUITextForHostDOM(text)`（将 `"时间冲突"` → `"时间\u200B冲突"`、`"时间有冲突"` → `"时间\u200B有冲突"`、`"上课时间与其他教学班有冲突"` → `"上课时间与其他教学班\u200B有冲突"`）。
2. 在途操作收尾窗口跟踪器 `inFlightUntilByCourse = new Map()`：
   - 当 `uiLogHook` 收到 `courseCode` 关联日志且消息包含 `"检测到需要替换课程"` 或 `"找到选课元素，正在点击"` 时，设置 `inFlightUntilByCourse.set(courseCode, Date.now() + 5500)`。
   - 当收到同一 `courseCode` 的终态日志（`"确认选课成功"`、`"选课请求已发送但未确认成功"`、`"时间冲突"`、`"退选失败"`、`"未找到可点击的选课元素"`、`"选择教学班失败"`）时，立即清除 `inFlightUntilByCourse.delete(courseCode)`。
   - `hasPendingInFlightOps()`：清理已过期条目后，检查是否存在未过期 `inFlightUntilByCourse` 条目或任意 `courseStates` 中 `state.selecting === true`。
   - `isCourseMutationLocked()`：返回 `Boolean(isRunning || isScheduled || hasPendingInFlightOps())`。
3. 滑窗按签名折叠日志引擎与 `interceptLogs()` 归一：
   - `interceptLogs()` 设置 `uiLogHook` 并令 `window.log = log;`（纯别名引用，不再额外包裹调用 `addUILog`，保证 `window.log(...)` 与内部 `log(...)` 行为完全一致且只写一次）。
   - `uiLogHook(type, message, courseCode)` 内部：
     1. 先更新上述在途窗口跟踪；若消息命中启停/定时/控制台课程变更里程碑（`"🚀 开始监控"`、`"⏹️ 抢课脚本已停止"`、`"已达到最大尝试次数"`、`"所有课程已完成"`、`"⏰ 定时"`、`"已添加课程 "`、`"已从监控列表中移除课程"`、`"已更新课程配置"`），在日志落盘后同步调用 `updateStatusDisplay()` 实现零延迟状态同步。
     2. 过滤 `/^第 \d+ 次尝试抢课(?:\s|$)/` 心跳行，以及以 `"🔍 过滤器检查 -"` 或 `"   "`（三空格缩进过滤子行，注意 `getStatus`/`debug` 的两空格缩进如 `"  时间冲突教学班:"` 正常保留并脱敏写入！）开头的冗余行。
     3. 其余日志经 `addUILog(type, prefix + message)` 统一走 `sanitizeUITextForHostDOM()` 脱敏、里程碑分代（`uiLogEpoch`）与同代最近 30 条 `(type, safeMessage)` 签名就地折叠（更新时间戳并渲染 `×N` 重复计数），超 100 条时兼容 `removeChild` 与数组 `shift()` 安全裁剪。

- [ ] **Step 3: 升级深海战术控制台 v2.4 样式、常驻主控坞布局、引用校验行内编辑器与定时复位**

1. **CSS 与布局（`createUI`）**：
   - `#courseGrabberUI` 保留全部既有 CSS 变量，新增 `color-scheme: dark;`、`font-variant-numeric: tabular-nums;` 与宿主 Bootstrap 3 表单/按钮样式隔离规则。
   - 头部 `.cg-header` 内保留 `.cg-title` 与 `#cg-minimize-btn` / `#cg-close-btn`，新增 `#cg-minimized-text` 实时状态胶囊摘要。
   - 状态区保留 `#cg-status-display` 与 `#cg-status-text`，内嵌 `#cg-metric-attempts`、`#cg-metric-active`、`#cg-metric-selected`。
   - 添加课程区：双列微标签网格（`#cg-course-code` + `#cg-course-priority`）+ `<details class="cg-advanced-details" id="cg-advanced-filters">`（含 `#cg-filter-draft-badge` 及 `#cg-time-filter`、`#cg-teacher-filter`、`#cg-replace-code`）+ `#cg-add-course`（文案 `+ 添加课程`）。
   - 目标课程列表区：标题附 `#cg-course-count-badge`；每张卡片含稳定徽章 `#cg-course-state-${index}`（`待启动` / `监控中` / `抢课中` / `已选上` / `排课受阻` / `失败停用`）与 SVG 图标编辑/删除按钮（按钮无敏感文字）。
   - 定时开抢区：`#cg-schedule-time` 带 `step="1"`；`#cg-schedule-btn` 初始与复位文案为 `⏰ 设定`，倒计时期间为 `⏰ 撤回`。
   - 运行日志区：标题栏带 `#cg-clear-log-btn`（文案 `🧹 清空`）。
   - 底部常驻主控坞 `.cg-footer`：固定放置 `#cg-start-btn`、`#cg-stop-btn`、`#cg-status-btn`、`#cg-debug-btn`。
2. **交互闭环与一致性校验**：
   - `makeDraggable(element)`：忽略 `.cg-controls` 点击，优先 `document.addEventListener` 并做视口边界钳制，回退兼容 `document.onmousemove`。
   - `updateStatusDisplay()`：
     - 更新 `#cg-status-text`、`#cg-minimized-text`、`#cg-metric-attempts`（`attemptCount`）、`#cg-metric-active`（`isRunning ? activeCourses.size : 0`）、`#cg-metric-selected`（`selectedCourses.size`）。
     - 同步按钮禁用态：`startBtn.disabled = Boolean(isRunning || isScheduled)`、`stopBtn.disabled = !isRunning`、`addBtn.disabled = isCourseMutationLocked()`。
     - 若处于编辑态（`editingCourseIndex !== null`），校验 `isCourseMutationLocked()` 或 `TARGET_COURSES[editingCourseIndex] !== editingTargetRef || serializeCourse(editingTargetRef) !== editingBaseSig`——一旦触发锁定或检测到外部控制台篡改，立即清空编辑态并调用 `updateCourseList()` 重绘。
     - 若未处于编辑态（`editingCourseIndex === null`），只要 `serializeCourseList(TARGET_COURSES) !== lastRenderedCoursesSig`（不论是否在运行中！），立即调用 `updateCourseList()` 重绘，确保运行期控制台 `grab.addCourse` / `grab.removeCourse` 也能使卡片与徽章严格对齐；签名未变时仅就地更新 `#cg-course-state-${index}` 与卡片动作按钮 `disabled`。
   - `window.editCourseUI(index)` / `window.saveCourseEditUI(index)` / `window.cancelCourseEditUI()` / `window.removeCourseUI(index)`：
     - 入口统一检查 `isCourseMutationLocked()`；`saveCourseEditUI(index)` 保存前再次校验 `TARGET_COURSES[index] === editingTargetRef && serializeCourse(editingTargetRef) === editingBaseSig`，不一致则拒绝覆盖、告警并重绘；按钮文案使用 `💾 保存` 与 `↩ 返回`，不调用 `prompt()`。
   - `setScheduledStart` / `cancelScheduledStart` / `updateCountdown`：
     - 抽出 `handleScheduleSubmit()`，在倒计时归零与手动撤回时均将 `#cg-schedule-btn.onclick` 重绑回 `handleScheduleSubmit`；移除原 3198、3215、3276 行紧邻 `log()` 的 3 处重复 `addUILog`；修正最后 10 秒闪烁动画为 `"cg-timer-pulse 0.6s infinite"` 并在复位时清空 `style.animation = ""`。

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
3. 同步更新 `README.md` 中界面说明（行内编辑、实时指标、定时按钮文案 `⏰ 设定` / `⏰ 撤回`、运行期及停止后约 5 秒在途操作收尾窗口的修改锁定说明），并将原「开发与贡献」章节升级为 **🍴 Fork 与各校选课系统二次开发指南**（列出课程头匹配、教学班字段提取、容量判断、选退课按钮/弹窗匹配、列表刷新 5 大核心适配函数定位表及本地 `node --test` 自测命令），清理引导向已归档上游仓库新建 Issue / PR 的过时表述。

- [ ] **Step 2: 执行全量回归测试与 Git 补丁格式校验**

Run:
```bash
node --check courseGrabber.js && node --test tests/courseGrabber-selected-courses.test.mjs tests/ui-control-panel-contract.test.cjs && git diff --check
```
Expected: 全部命令退出码 0，18/18 测试通过，无空白或格式错误。
