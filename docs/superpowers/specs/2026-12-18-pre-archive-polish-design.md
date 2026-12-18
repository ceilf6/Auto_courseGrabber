# 归档前终版界面优化与文档收官设计（Pre-Archive Polish Design）

## 背景与目标

仓库作者已进入大四阶段，后续无法再访问学校正方教务选课系统进行实测与维护，计划在完成存量 Issue / PR 清理后正式归档（GitHub Archive）本仓库（当前 1063+ Stars），供后续各高校同学通过 Fork 针对本校选课系统继续二次开发。

在正式归档前，需对项目进行一轮**零业务回归风险**的终版打磨：
1. **优化图形化控制面板界面与交互体验**：解决当前面板在真实正方教务页面（Bootstrap 3 + `zftal-ui.css`）下首屏高度溢出、核心操作按钮被折叠至滚动区下方、原生暗色表单控件图标不可见、按钮内深色 Emoji 对比度极低、最小化态丢失运行信息、编辑课程连弹 3 次阻塞式 `prompt()` 等体验痛点。
2. **修复仅限 UI 绑定层的既有缺陷**（严禁触碰选课核心策略与页面 DOM 检索逻辑）：修复 `interceptLogs()` 作用域失效导致运行日志区空白、自动停止或控制台调用后开始/停止按钮状态失步、停机后直接读取 `activeCourses.size` 产生虚假监控计数、定时开抢触发一次后按钮事件自锁（`onclick = onclick`）及倒计时动画名拼写错误（`timerPulse`）、课程列表未转义 HTML 特殊字符等问题。
3. **更新归档版 `README.md` 与脚本头注释**：清晰说明作者大四无法继续访问选课系统及归档原因，致谢社区关注，并提供面向各高校正方页面定制的 **Fork 二次开发适配指南**。

---

## 核心红线（绝不破坏当前功能）

由于无法在真实选课窗口期连线教务后端回归，以下核心抢课链路与对外契约**严格保持零行为变更**：

1. **抢课核心函数只读不动（字节级保持原样，仅列出 2 项显式最小例外）**：
   - **完全只读函数名单**：
     - 课程与教学班检索：`isCourseCode`、`extractCourseNameFromJxbmc`、`isCourseHeadMatching`、`findMatchingCourseHeads`、`getCourseSectionFromHead`、`getTeachingRowsInCourseSection`、`expandCourseByCode`、`forceExpandTargetCourses`、`forceExpandTargetCoursesAggressive`、`isRowMatchingCourse`、`findAllTeachingClasses`、`findAllCoursesTeachingClasses`
     - 教学班解析、过滤与容量判定：`extractTeachingClassInfo`、`matchesTimeFilter`、`matchesTeacherFilter`、`matchesFilters`、`checkTeachingClassCapacity`、`checkTimeConflictWarning`
     - 退选、选课、列表刷新与启停控制：`findSelectedCourseRows`、`isTeachingClassMatchingIdentifier`、`dropCourse`、`selectTeachingClass`、`refreshCourseList`、`attemptGrabCourse`、`startGrabbing`、`stopGrabbing`、`getStatus`、`addCourse`、`removeCourse`
   - **唯一允许的非 UI 区最小例外（共 2 处）**：
     1. 在 `log()`（`courseGrabber.js:344-372`）末尾追加包裹在 `try/catch` 内的可选回调 `if (typeof uiLogHook === "function") uiLogHook(type, message, courseCode);`，不改变任何控制台输出与返回值。
     2. 在 `attemptGrabSingleCourse()` 换课分支（`courseGrabber.js:1712-1716`、`1726-1727`、`1735-1736`）仅移除紧跟在 `log()` 后方的 3 处重复手工 `addUILog && addUILog(...)` 语句，避免 `uiLogHook` 生效后同一事件在面板打印两次；其余逻辑一字不改。`startGrabbing` 内部原有的 `needsFiltering` IIFE 保持原样不动。
2. **宿主全页 DOM 扫描防自污染红线（全面板渲染统一脱敏）**：
   - 核心函数 `checkTimeConflictWarning()`（`courseGrabber.js:1005-1024`）会遍历 `document.querySelectorAll("*")` 的 `textContent` 查找 `"所选教学班的上课时间与其他教学班有冲突"`、`"上课时间与其他教学班有冲突"`、`"时间冲突"`、`"时间有冲突"`。因此，**写入 `#courseGrabberUI` 任意节点的文本（包含运行日志、状态/最小化文案、课程卡片展示的课程名/过滤词/替换课程号、行内编辑标题及所有静态说明文案）必须统一经过 `sanitizeUITextForHostDOM()` 脱敏**（将 `"时间有冲突"` 替换为 `"时间\u200B有冲突"`、`"时间冲突"` 替换为 `"时间\u200B冲突"`，由于前两个长句均包含 `"时间有冲突"` 子串，此替换同时打断全部 4 个检测词；HTML 模板插值统一封装为 `safeUIHtml(v) = escapeHtml(sanitizeUITextForHostDOM(v))`，冲突状态徽章文案采用 `"排课受阻"`），从根源上杜绝用户输入含 `"时间冲突"` 的课程名/过滤词或 `grab.status()` / 冲突日志触发 `checkTimeConflictWarning()` 误判，同时保持浏览器 DevTools 控制台原始日志一字不变。
   - 核心函数 `selectTeachingClass()` / `dropCourse()`（`courseGrabber.js:1207`、`1374`、`1396`、`1421`）会扫描 `document.querySelectorAll('button, input[type="button"], a')` 的 `textContent` 匹配 `"确定"`、`"确认"`、`"提交"`、`"OK"`、`"取消"`、`"关闭"`、`"选课"`、`"退选"`。因此，`#courseGrabberUI` 内所有 `<button>` / `<a>` 的 `textContent` **严禁包含上述 8 个词**（统一使用 `"⏰ 设定"` / `"⏰ 撤回"`、`"💾 保存"` / `"↩ 返回"`、`"🧹 清空"`、`"🚀 开始抢课"`、`"⏹️ 停止"`、`"−"` / `"□"` / `"×"`）。面板内部不使用 `<table>` / `<tr>` 标签。
3. **既有 DOM 合约、公开 API 与旧轻量 VM 桩 100% 兼容**：
   - 保留 `#courseGrabberUI`、`.cg-header` 及全部既有元素 ID（`cg-close-btn`、`cg-minimize-btn`、`cg-status-display`、`cg-status-text`、`cg-course-code`、`cg-course-priority`、`cg-time-filter`、`cg-teacher-filter`、`cg-replace-code`、`cg-add-course`、`cg-course-list`、`cg-schedule-time`、`cg-schedule-btn`、`cg-timer-display`、`cg-start-btn`、`cg-stop-btn`、`cg-status-btn`、`cg-debug-btn`、`cg-log-area`）。
   - 保留 `window.grab` 全量方法与属性、`window.showGrabberUI`、`window.editCourseUI`、`window.removeCourseUI`、`window.log`。
   - 保留 `tests/ui-control-panel-contract.test.cjs` 校验的全部 CSS 设计变量（`--cg-ink:`、`--cg-surface:`、`--cg-success:`、`--cg-warning:`、`--cg-danger:`、`@media (max-width: 520px)`、`@media (prefers-reduced-motion: reduce)`、`:focus-visible`），不引入任何外部字体、CDN 资源或构建步骤，保持 `courseGrabber.js` 单文件粘贴即用。
   - 兼容 `tests/ui-control-panel-contract.test.cjs` 既有轻量 `createDocument()` VM 桩：该桩未提供 `setTimeout`、`document.querySelectorAll`、`element.addEventListener`、`element.removeChild`、`element.firstChild`，且 `classList` 仅实现 `toggle`/`contains`。因此 `createUI()` 初始化、添加课程、最小化与关闭路径绝不无条件依赖上述缺失方法（统一走属性绑定与特性检测）。

---

## 界面与体验优化设计

### 1. 视觉与空间架构（深海战术控制台 v2.4）

- **首屏信息密度重构**：
  - **双栏紧凑主输入行**：将「课程号 / 课程名称」（`#cg-course-code`，主列）与「优先级」（`#cg-course-priority`，右列固定紧凑宽度）并排展示，并为两项配备显式微标签（`课程识别（课号/课名）`、`优先级（1最高）`），消除原先单独一行无标签裸数字 `1` 的语义不明问题。
  - **折叠式高级筛选项**：将 `#cg-time-filter`、`#cg-teacher-filter`、`#cg-replace-code` 收纳进原生 `<details class="cg-advanced-details">`（「筛选与换课条件（可选）」），右侧实时显示已填写项计数角标；三个 `<input>` 始终驻留 DOM，不破坏任何 `getElementById` 读取与赋值逻辑。支持在输入框按 `Enter` 直接触发添加课程。
  - **底部常驻主控坞（Sticky Action Dock）**：将「🚀 开始抢课 / ⏹️ 停止」及「📊 查看状态 / 🔍 调试」独立为面板底部固定操作区（`.cg-footer`），与中部可滚动内容区（`.cg-body`）分离。在 `1280×800` 常规笔记本视口下无需滚动即可随时启动或紧急停止。
- **宿主样式隔离与高对比视觉符号**：
  - 在 `#courseGrabberUI` 声明 `color-scheme: dark`，使浏览器原生 `datetime-local` 日历图标、`number` 微调控件及滚动条自动呈现清晰浅色暗黑态；重置表单控件在正方页面 Bootstrap 3 / `zftal-ui.css` 全局规则下的 `margin`、`line-height` 与 `font`。
  - 替换深色按钮上低对比度甚至不可见的暗色 Emoji（如 `➕`、`🗑️`、`✏️`）为高对比内联 SVG 矢量图标或明亮几何字符（`+ 添加课程`、编辑/删除矢量图标按钮，按钮 `textContent` 不含宿主弹窗敏感词），所有指标数字、倒计时与日志时间戳统一启用 `font-variant-numeric: tabular-nums` 等宽数字对齐。
- **胶囊态最小化与视口安全拖拽**：
  - 最小化（`.cg-minimized`）不再隐藏标题变成无意义的 `112px` 空白块，而是收缩为紧凑的**实时状态胶囊**，展示状态呼吸灯与简要进度（如 `自动抢课 · 待命`、`抢课中 · 已选 0/2` 或 `定时待命`）及还原/关闭按钮。
  - `makeDraggable()` 点击 `.cg-controls` 按钮时不触发拖拽；优先使用 `document.addEventListener` 避免覆盖宿主页面 `jquery.dragsort.js` 的 `document.onmousemove`；拖拽坐标限制在视口可见边界内，防止面板被拖出屏幕外无法找回。

### 2. UI 绑定层缺陷修复与交互闭环

1. **顶部战术仪表盘、运行态派生指标与即时按钮同步（`updateStatusDisplay`）**：
   - 在保留 `#cg-status-text` 的同时，在状态区并列展示三项实时指标：
     - **轮询次数**：`attemptCount`
     - **监控中**：`isRunning ? activeCourses.size : 0`（`stopGrabbing()` 不会清空 `activeCourses`，UI 层基于 `isRunning` 派生当前监控数量以避免停机后显示虚假监控数，同时保持 `grab.status()` 原有返回结构不变）
     - **已选成功**：`selectedCourses.size`
   - 统一同步按钮禁用态：`#cg-start-btn.disabled = Boolean(isRunning || isScheduled)`、`#cg-stop-btn.disabled = !isRunning`、`#cg-add-course.disabled = isCourseMutationLocked()`。
   - **即时同步 + 周期兜底**：除 1 秒 `setInterval(updateStatusDisplay, 1000)` 兜底外，当 `uiLogHook` 捕获到启停或定时里程碑日志（如 `🚀 开始监控`、`⏹️ 抢课脚本已停止`、`已达到最大尝试次数`、`所有课程已完成`、`⏰ 定时`、`已添加课程`、`已从监控列表中移除课程`、`已更新课程配置`）时**同步立即触发 `updateStatusDisplay()`**，使控制台调用 `window.grab.start()` / `window.grab.stop()` / `window.grab.addCourse()` / `window.grab.removeCourse()` 后面板按钮与指标零延迟刷新。
2. **课程卡片安全渲染、有界单调在途收尾锁、明确徽章优先级与全表一致性行内编辑**：
   - **HTML 转义与宿主脱敏合一**：所有卡片与行内编辑渲染插值统一使用 `safeUIHtml(v) = escapeHtml(sanitizeUITextForHostDOM(v))`。
   - **单调有界在途选退课收尾冷却锁（`uiMutationCooldownUntil`）**：
     - 核心 `stopGrabbing()` 仅清理轮询与刷新定时器，无法撤销已触发的异步回调：换课退选链路（`dropCourse` `800ms + 1500ms` + 退选成功后 `1500ms` 延迟调用 `selectTeachingClass`，合计约 `3.8s`，且退选期间 `state.selecting` 为 `false`，可能跨轮重叠触发）以及选课点击确认链路（`500ms + 1000ms + 3000ms`，合计 `4.5s`；且当页面不存在匹配确认按钮时核心 `state.selecting` 永远不会复位为 `false`）。
     - 为避免”按单课程提前清除被重叠退选失败或 `grab.debug()` 日志误解锁”以及”依赖 `state.selecting` 在缺确认按钮时永久死锁”，UI 层采用**纯单调有界时间戳** `let uiMutationCooldownUntil = 0;`：
       1. 当 `uiLogHook` 捕获到换课退选起点（`type === "warning"` 且 `message.startsWith("🔄 检测到需要替换课程 ")`）时：`uiMutationCooldownUntil = Math.max(uiMutationCooldownUntil, Date.now() + 4200)`（覆盖至 `3.8s` 后的 `selectTeachingClass` 入口；若退选成功进入选课，则由下一条自动续期；若中途退选失败，最多 `4.2s` 自动解锁）。
       2. 当 `uiLogHook` 捕获到选课点击起点（`type === "info"` 且 `message === "找到选课元素，正在点击..."`）时：`uiMutationCooldownUntil = Math.max(uiMutationCooldownUntil, Date.now() + 5000)`（完整覆盖换课链后续 `3.8s + 5.0s = 8.8s` 或普通选课 `4.5s` 确认周期）。
       3. **不做任何提前删除，也不在停机后读取无上界的 `state.selecting`**，直接定义 `isCourseMutationLocked() = Boolean(isRunning || isScheduled || Date.now() < uiMutationCooldownUntil)`。任何重叠退选失败或 `grab.debug()` 调用均无法缩短已登记的保护期，任何缺失确认按钮的异常页面也严格在点击后 `5.0s`（换课全链最长约 `8.8s`）自动解锁，绝不死锁。
     - 锁定期间禁用并拦截面板的添加、行内编辑与删除操作（运行/定时态提示先停止抢课或撤回定时；停机收尾冷却态提示「仍有在途选退课操作正在收尾，请稍候（最长约 9 秒）再修改课程」）。
   - **确定性 6 级卡片状态徽章派生规则（`getCourseBadgeInfo(course)`）**：
     按以下严格优先级顺序计算每张卡片的 `#cg-course-state-${index}` 徽章：
     1. `selectedCourses.has(code) || state?.success` → **`已选上`**（绿色，停机后保留上次成功结果，下次 `grab.start()` 时由核心自动清空）；
     2. `state && !activeCourses.has(code) && state.conflicted.size > 0` → **`排课受阻`**（红色，仅当核心因该课全部教学班冲突将其移出 `activeCourses` 时命中，自动停机后仍保留该诊断结论）；
     3. `state && !activeCourses.has(code) && state.failed >= MAX_FAILED_ATTEMPTS` → **`失败停用`**（红色，连续失败达上限被核心移出 `activeCourses` 的诊断结论，停机后保留）；
     4. `isRunning && state?.selecting` → **`抢课中`**（琥珀色，仅运行期生效，手动停机后自动复位，不受缺确认按钮残留 `selecting=true` 影响）；
     5. `isRunning && activeCourses.has(code)` → **`监控中`**（青绿色，仅运行期生效，手动停机后即使 `activeCourses` 保留原集合也立即复位为 `待启动`）；
     6. 其余情况 → **`待启动`**（默认中性徽章）。
   - **全表快照一致性校验的行内编辑与防错删保护**：
     - 待机无锁态下调用 `window.editCourseUI(index)` 展开卡片行内编辑面板（支持一次修改优先级、时间过滤、教师过滤、替换课程，提供 `💾 保存` / `↩ 返回` 按钮，不调用 `prompt()`），同时记录被编辑课程对象引用 `editingTargetRef = course`、单课快照 `editingBaseSig = serializeCourse(course)` 以及**整表快照 `editingListBaseSig = serializeCourseList(TARGET_COURSES)`**；编辑展开期间其余非编辑卡片的编辑/删除按钮全部置 `disabled = true`。
     - 待机态下外部可能通过 `grab.config.setCourses(...)`、直接修改 `grab.config.getCourses()` 返回数组、或在曾启动并停止后残留 `activeCourses` 时调用 `grab.removeCourse(...)` 改变 `TARGET_COURSES`。一旦发生任何外部整表变更（`serializeCourseList(TARGET_COURSES) !== editingListBaseSig || TARGET_COURSES[editingCourseIndex] !== editingTargetRef`），`updateStatusDisplay()` 与 `saveCourseEditUI(index)` 均立即拒绝过期写入、退出编辑态、输出告警日志并重绘 `updateCourseList()`；`removeCourseUI(index)` 与 `editCourseUI(index)` 入口亦先核对 `serializeCourseList(TARGET_COURSES) === lastRenderedCoursesSig`，若外部刚修改过数组尚未经 1s 刷新，立即重绘列表并拒绝按过期索引操作，彻底杜绝写串或错删相邻课程。
     - 当无外部篡改时，每秒 `updateStatusDisplay()` **仅就地更新 `#cg-course-state-${index}` 的 `textContent` / `className` 与按钮 `disabled`**，绝不重建 `list.innerHTML`，确保行内编辑器未保存输入与焦点纹丝不动；非编辑态下只要 `serializeCourseList(TARGET_COURSES) !== lastRenderedCoursesSig`（含运行中控制台调用 `grab.addCourse` / `grab.removeCourse`），立即重绘列表保持卡片与徽章对齐。
3. **运行日志桥接、`interceptLogs` 兼容归一、按签名滑窗折叠去重（`×N`）与宿主扫描脱敏**：
   - **桥接与 `interceptLogs` 归一**：`interceptLogs()` 改写为绑定 `uiLogHook` 并设置 `window.log = log`（纯别名转发，不再在 `window.log` 内二次调用 `addUILog`），确保内部 `log(...)` 与外部 `window.log(...)` 走同一条脱敏与折叠管线且每次调用严格只产生一条日志记录；同步移除换课分支（3 处）与定时分支（`3198`、`3215`、`3276` 行共 3 处）紧贴 `log()` 的重复手工 `addUILog` 调用。
   - **分层降噪与滑窗签名折叠**：
     1. 轮询心跳日志（统一正则 `/^第 \d+ 次尝试抢课(?:\s|$)/`）仅输出至浏览器控制台，不写入 `#cg-log-area`。
     2. 过滤器逐行调试子明细（以 `🔍 过滤器检查 -` 或 3 空格缩进 `   ` 开头的调试行）仅保留在浏览器控制台，面板保留结论性的 `⏭️ 跳过教学班 ...` 日志；`startGrabbing` 启动阶段的 6 条配置摘要日志正常展示在面板中。
     3. 对其余面板日志建立**里程碑分代滑窗折叠**（`uiLogEpoch`）：凡遇关键状态变迁日志（`success` / `error` 级别、启动/停止/定时变更、用户增删改课程）即递增 `uiLogEpoch` 并新增独立日志行；在同一轮询窗口代次内（最近 30 条同代节点中），按 `(type, safeMessage)` 签名查找已有节点——若命中则就地更新时间戳并递增 `.cg-log-repeat`（`×2`、`×3`…），使持续空轮询期间日志节点数实现**零增长**。
   - **宿主关键词脱敏与一键清空**：所有写入日志节点的文本统一经过 `sanitizeUITextForHostDOM()` 处理；日志标题栏提供 `#cg-clear-log-btn`（「🧹 清空」），并对超 100 条裁剪逻辑做 `removeChild` 存在性防御。
4. **定时开抢事件复位与动画修复**：
   - 抽出统一的 `handleScheduleSubmit` 处理函数，修复 `setScheduledStart` 倒计时归零后 `onclick = onclick` 导致按钮永久绑定在 `cancelScheduledStart` 的缺陷；统一初始与复位按钮文案为 `⏰ 设定`、倒计时期间文案为 `⏰ 撤回`（避开宿主 `"确定"` / `"取消"` 按钮扫描）；为 `#cg-schedule-time` 增加 `step="1"` 支持秒级定时；将 `updateCountdown` 最后 10 秒动画名修正为已定义的 `cg-timer-pulse` 并在复位时清除行内 `style.animation = ""`。

### 3. 归档版 README 与二次开发指引

- 在 `README.md` 顶部徽章区增加 `status-archived` 徽章，并在首屏醒目位置新增 **📌 仓库归档说明（Archive Notice）**：诚恳说明作者已大四、后续无法访问学校选课系统进行测试与维护，因此归档本仓库，感谢上千 Star 的支持，并引导大家 Fork 开发。
- 将原「贡献指南（欢迎提交 Issue 和 PR）」改造为 **🍴 Fork 与各校选课系统二次开发指南**：列出 `courseGrabber.js` 中各高校正方系统最常出现差异的 5 个 DOM 适配切入点（课程头检索、教学班字段提取、余量判定、选退课弹窗确认、列表刷新方式）及本地自测命令（`node --check`、`node --test` 与本地 HTML 夹具验证），同步更新使用说明（含运行中及停止后最长约 9 秒在途操作收尾窗口的修改锁定提示）并清理引导向已归档上游仓库提 Issue 的旧提示，将 `courseGrabber.js` 首行维护状态注释更新为 `（已归档，欢迎 Fork 二次开发）`。
