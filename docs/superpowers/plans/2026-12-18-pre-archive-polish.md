# 归档前终版界面优化与文档收官 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在严格保持既有自动选课核心逻辑、DOM ID 合约与 `window.grab` 接口零破坏的前提下，完成控制面板视觉与交互体验升级、修复 UI 绑定层既有缺陷、补齐回归测试，并更新大四毕业归档版 `README.md` 与 Fork 二次开发指南。

**Architecture:** 维持 `courseGrabber.js` 单文件零依赖架构，所有代码改动严格限定在顶部状态注释、日志桥接钩子与 `// ========== UI界面 ==========` 区域（及移除 6 处与 `log()` 紧邻重复的手工 `addUILog` 调用），不改动任何课程检索、过滤匹配、容量判断、退选/选课点击与刷新轮询算法。通过 Node.js 内置 `node:test` 扩展静态与 VM 运行时合约测试，并使用本机 Chrome（Playwright）在独立夹具与真实正方 HTML 快照（`web结构/展开后页面结构/自主选课.html`）上做零报错及多视口渲染验收。

**Tech Stack:** 原生 JavaScript (ES6+)、CSS Variables (`color-scheme: dark`)、Node.js `node:test` + `node:vm`、Playwright + Chrome 本地夹具验证。

---

## 文件结构与职责边界

- Modify: `courseGrabber.js`
  - 第 1 行：将 `（持续维护、更新中）` 更新为 `（已归档，欢迎 Fork 二次开发）`。
  - `log()`（约 344–372 行）与 `interceptLogs()`（约 3168–3176 行）：引入内部 `let uiLogHook = null;`，在 `log()` 末尾安全回调 `uiLogHook(type, message, courseCode)`；移除换课分支（1712、1726、1735 行）及定时分支（3198、3215、3276 行）与 `log()` 紧邻重复的 `addUILog` 调用。
  - `startGrabbing()`（约 1867–1884 行）：提取纯函数 `hasAnyFilterConfigured(courses)` 供启动与运行中 UI 动态增删改课程共用，不改变原有判定结果。
  - `createUI()` / `makeDraggable()` / `bindUIEvents()` / `updateCourseList()` / `removeCourseUI` / `editCourseUI` / `updateStatusDisplay()` / `addUILog()` / `setScheduledStart()` / `cancelScheduledStart()` / `updateCountdown()`（约 2328–3322 行）：升级深海战术控制台 v2.4 布局样式与 UI 交互闭环。
- Modify: `tests/ui-control-panel-contract.test.cjs`
  - 在完整保留既有 3 条合约测试的基础上，新增 HTML 转义、日志桥接与连续折叠、状态栏指标与开始/停止按钮自动同步、行内课程编辑、运行中动态增删课程、定时开抢触发后重新绑定的回归测试。
- Modify: `README.md`
  - 顶部新增归档徽章与 **📌 仓库归档说明**（说明作者大四无法继续访问选课系统、正式归档原因与致谢），更新图形化界面与使用说明细节，并将原贡献章节升级为 **🍴 Fork 与各校选课系统二次开发指南**。

---

### Task 1: 编写 UI 交互修复与升级的失败回归测试（TDD Red）

**Files:**
- Modify: `tests/ui-control-panel-contract.test.cjs`
- Test: `tests/ui-control-panel-contract.test.cjs`

- [ ] **Step 1: 在 `tests/ui-control-panel-contract.test.cjs` 中扩展 VM 测试辅助并新增回归用例**

保留原有 3 个 `test(...)` 用例完全不变，在其后追加以下测试：
1. **日志桥接、连续轮询折叠与清空**：调用 `window.grab.start([{ code: "23286514", priority: 1 }])` 后验证 `#cg-log-area` 实际收到运行日志（修复前为空）；连续输出两条无事件轮询日志后验证日志节点就地折叠并带 `×` 计数而非无限堆叠；点击 `#cg-clear-log-btn` 后日志清空。
2. **状态仪表盘与按钮状态自动同步**：启动抢课后 `#cg-start-btn.disabled === true` 且 `#cg-stop-btn.disabled === false`；直接通过控制台 `window.grab.stop()` 停止并触发状态刷新后，验证 `#cg-start-btn.disabled === false` 且 `#cg-stop-btn.disabled === true`，同时状态区展示轮询次数与已选计数。
3. **HTML 转义与卡片行内编辑（无需阻塞 `prompt`）**：添加含特殊字符的课程名（如 `C++ & <数据结构>`），验证 `#cg-course-list` 的 `innerHTML` 已安全转义 `&lt;数据结构&gt;`；调用 `window.editCourseUI(0)` 验证在面板内渲染行内编辑输入框（支持修改优先级、时间/教师过滤与替换课程）并通过 `window.saveCourseEditUI(0)` 保存生效，全程不触发 `window.prompt`。
4. **运行中通过 UI 动态增删课程同步 `activeCourses`**：在 `window.grab.start()` 运行期间通过 `#cg-add-course` 添加新课后，`window.grab.status().status.activeCourses` 包含新课；通过 `window.removeCourseUI` 删除全部课程后自动安全停机。
5. **定时开抢倒计时触发后 `#cg-schedule-btn` 可再次设置定时**：设置未来时间启动定时，推进时钟触发自动开抢并停止后，再次设置新的未来时间点击 `#cg-schedule-btn`，验证重新进入定时状态而非误调 `cancelScheduledStart`。

- [ ] **Step 2: 运行测试确认新用例按预期失败，且既有 12 项测试仍可定位基线**

Run:
```bash
node --test tests/courseGrabber-selected-courses.test.mjs tests/ui-control-panel-contract.test.cjs
```
Expected: 原有 12 项测试通过，新增的 5 项回归测试失败（验证测试有效性）。

---

### Task 2: 实现日志桥接、状态仪表盘、定时修复与行内编辑逻辑

**Files:**
- Modify: `courseGrabber.js`
- Test: `tests/courseGrabber-selected-courses.test.mjs`, `tests/ui-control-panel-contract.test.cjs`

- [ ] **Step 1: 修复 `log()` -> `uiLogHook` 桥接并清理重复手工 `addUILog`**

在 `courseGrabber.js` 全局状态区声明 `let uiLogHook = null;` 与 `let editingCourseIndex = null;`：
- 在 `log(message, type = "info", courseCode = null)` 完成 `console.log` 输出后执行：
  ```javascript
  if (typeof uiLogHook === "function") {
    try {
      uiLogHook(type, message, courseCode);
    } catch (e) {
      // 忽略 UI 日志渲染异常，绝不影响抢课主流程
    }
  }
  ```
- 将 `interceptLogs()` 更新为绑定 `uiLogHook = (type, message, courseCode) => { const prefix = courseCode ? `[${courseCode}] ` : ""; addUILog(type, prefix + message); };` 并保留 `window.log = log;`。
- 移除换课分支（原 1712、1726、1735 行）及定时分支（原 3198、3215、3276 行）紧贴 `log()` 的重复手工 `addUILog(...)` 调用。

- [ ] **Step 2: 提取 `hasAnyFilterConfigured(courses)` 与 `escapeHtml(value)` 工具函数**

```javascript
function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function hasAnyFilterConfigured(courses) {
  if (GLOBAL_TIME_FILTER.length > 0 || GLOBAL_TEACHER_FILTER.length > 0) {
    return true;
  }
  if (!courses || !Array.isArray(courses)) {
    return false;
  }
  for (let course of courses) {
    if (
      course &&
      typeof course === "object" &&
      ((course.timeFilter && course.timeFilter.length > 0) ||
        (course.teacherFilter && course.teacherFilter.length > 0))
    ) {
      return true;
    }
  }
  return false;
}
```
在 `startGrabbing` 中复用 `hasAnyFilterConfigured(coursesToGrab)`，保持原有日志与 `click2expend_enabled` 赋值逻辑完全一致。

- [ ] **Step 3: 升级控制面板 HTML 结构、CSS 样式系统与交互闭环**

在 `createUI()` 及配套 UI 函数中完成以下改进（严格保留所有既有 ID 与 CSS 变量名）：
1. **样式系统（`style.textContent`）**：
   - `#courseGrabberUI` 增加 `color-scheme: dark;`，细化层次边框、微光顶边与 `font-variant-numeric: tabular-nums;`；使用 `#courseGrabberUI input`、`#courseGrabberUI button`、`#courseGrabberUI details` 精确重置宿主 Bootstrap 3 污染。
   - 新增双列输入网格 `.cg-form-row` + `.cg-field-label`、折叠高级面板 `.cg-advanced-details` / `.cg-advanced-summary`、状态指标栏 `.cg-metrics-grid` / `.cg-metric-card`、卡片内联编辑器 `.cg-inline-editor`、日志折叠计数徽章 `.cg-log-repeat`、底部常驻操作坞 `.cg-footer`、以及带实时进度摘要的胶囊最小化态 `.cg-minimized`（显示 `.cg-minimized-summary`）。
2. **结构布局（`ui.innerHTML`）**：
   - 头部增加 `.cg-minimized-summary`（默认隐藏，最小化时显示 `待命` / `抢课中` / `定时中` 实时摘要）。
   - 状态区保留 `#cg-status-display` 与 `#cg-status-text`，并在下方紧接三格紧凑指标（轮询 `#cg-metric-attempts`、监控 `#cg-metric-active`、已选 `#cg-metric-selected`）。
   - 添加课程区采用 `课程号/名称` + `优先级` 双栏带标签布局；`#cg-time-filter`、`#cg-teacher-filter`、`#cg-replace-code` 置于 `<details class="cg-advanced-details" id="cg-advanced-filters">` 内，标题右侧 `#cg-filter-draft-badge` 动态显示当前已填可选项数；各输入框支持 `Enter` 快捷触发添加。
   - 目标课程列表标题栏显示课程总数徽章 `#cg-course-count-badge`；空态提供清晰引导文案。
   - 定时开抢 `#cg-schedule-time` 添加 `step="1"`，`#cg-schedule-btn` 统一文案为 `⏰ 设置`。
   - 运行日志标题栏右侧增加 `#cg-clear-log-btn`（「清空」按钮）。
   - 主控按钮组（`#cg-start-btn`、`#cg-stop-btn`、`#cg-status-btn`、`#cg-debug-btn`）置于 `.cg-body` 下方的固定 `.cg-footer` 操作坞，首屏始终可见。
3. **交互与状态同步函数**：
   - `makeDraggable(element)`：忽略 `.cg-controls` 内部点击；在支持 `document.addEventListener` 的浏览器环境使用事件监听并在拖拽时将 `left`/`top` 钳制在视口安全范围内，回退兼容 `document.onmousemove`。
   - `updateStatusDisplay()`：更新 `#cg-status-text`、三个指标数字、最小化胶囊文案，统一同步 `#cg-start-btn.disabled = Boolean(isRunning || isScheduled)` 与 `#cg-stop-btn.disabled = !isRunning`，并在运行态变化时刷新课程卡片运行状态角标。
   - `updateCourseList()` / `window.editCourseUI(index)` / `window.saveCourseEditUI(index)` / `window.cancelCourseEditUI()` / `window.removeCourseUI(index)`：全量使用 `escapeHtml()`；支持卡片内联编辑优先级、时间过滤、教师过滤、替换课程；当 `isRunning` 时动态增删改同步 `activeCourses`、`courseStates` 与 `click2expend_enabled`（删空时自动停止抢课或取消定时）。
   - `addUILog(type, message)`：对连续相同消息或连续无事件轮询心跳（`第 N 次尝试抢课 (活跃课程: M)`）就地折叠并递增 `.cg-log-repeat`（`×N`），防御性裁剪超 100 条日志。
   - `setScheduledStart` / `cancelScheduledStart` / `updateCountdown`：抽出 `handleScheduleSubmit()` 并在倒计时触发及取消时正确重绑 `#cg-schedule-btn.onclick`；对 UI 节点增加空值防御；将最后 10 秒闪烁动画修正为 `cg-timer-pulse 0.6s infinite` 并在复位时清理 `style.animation = ""`。

- [ ] **Step 4: 运行语法检查与全部单元/合约测试（TDD Green）**

Run:
```bash
node --check courseGrabber.js && node --test tests/courseGrabber-selected-courses.test.mjs tests/ui-control-panel-contract.test.cjs
```
Expected: 语法检查 0 错误，全部单元与 UI 合约测试 100% 通过。

---

### Task 3: 真实浏览器多视口与正方教务 DOM 夹具视觉验收

**Files:**
- Verify: `tests/ui-control-panel-fixture.html`
- Verify: `web结构/展开后页面结构/自主选课.html`

- [ ] **Step 1: 使用 Playwright + Chrome 在独立夹具与正方真实页面快照上做自动化交互与截图核验**

验证场景：
1. `1280×800` 与 `1280×900` 桌面视口下注入 `web结构/展开后页面结构/自主选课.html`：确认首屏无需滚动即可同时看到状态仪表盘、添加课程、目标课程列表及底部「开始抢课 / 停止」主控坞，且宿主 Bootstrap 3 样式无错位污染、控制台零报错。
2. 展开可选筛选折叠区、添加多门课程、触发行内编辑、启动抢课观察实时日志折叠与状态徽章、切换胶囊最小化态、以及 `390×844` 移动端窄屏自适应截图核验。

---

### Task 4: 更新大四归档版 `README.md` 与脚本头注释

**Files:**
- Modify: `README.md`
- Modify: `courseGrabber.js:1`

- [ ] **Step 1: 更新 `courseGrabber.js` 首行状态注释与 `README.md` 归档说明及 Fork 开发指南**

1. `courseGrabber.js` 第 1 行更新为：
   `// 仓库地址（已归档，欢迎 Fork 二次开发）: https://github.com/ceilf6/Auto_courseGrabber`
2. `README.md` 顶部增加归档状态徽章与 **📌 仓库归档说明（Archive Notice）**：
   - 说明作者已大四，后续无法再访问学校选课系统进行测试、复现与维护，因此在清理完 Issue / PR 并完成终版界面与稳定性打磨后将本仓库正式归档（Archive）。
   - 感谢所有同学的 Star 与支持，鼓励后续同学直接 **Fork** 本仓库并根据各自学校的正方选课系统页面定制开发。
3. 更新 `README.md` 中界面特性与编辑过滤器说明（反映行内编辑与实时状态仪表盘），并将原「开发与贡献」章节升级为 **🍴 Fork 与各校选课系统二次开发指南**（附核心 DOM 适配函数速查表与本地测试命令），移除引导在已归档仓库新建 Issue / PR 的过时提示。

- [ ] **Step 2: 执行全量回归验证与空白检查**

Run:
```bash
node --check courseGrabber.js && node --test tests/courseGrabber-selected-courses.test.mjs tests/ui-control-panel-contract.test.cjs && git diff --check
```
Expected: 全部检查 exit 0，无任何语法、测试或空白格式错误。
