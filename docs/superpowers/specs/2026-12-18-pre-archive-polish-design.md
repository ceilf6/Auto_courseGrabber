# 归档前终版界面优化与文档收官设计（Pre-Archive Polish Design）

## 背景与目标

仓库作者已进入大四阶段，后续无法再访问学校正方教务选课系统进行实测与维护，计划在完成存量 Issue / PR 清理后正式归档（GitHub Archive）本仓库（当前 1063+ Stars），供后续各高校同学通过 Fork 针对本校选课系统继续二次开发。

在正式归档前，需对项目进行一轮**零业务回归风险**的终版打磨：
1. **优化图形化控制面板界面与交互体验**：解决当前面板在真实正方教务页面（Bootstrap 3 + `zftal-ui.css`）下首屏高度溢出、核心操作按钮被折叠至滚动区下方、原生暗色表单控件图标不可见、按钮内深色 Emoji 对比度极低、最小化态丢失运行信息、编辑课程连弹 3 次阻塞式 `prompt()` 等体验痛点。
2. **修复仅限 UI 绑定层的既有缺陷**（严禁触碰选课核心策略与页面 DOM 检索逻辑）：修复 `interceptLogs()` 作用域失效导致运行日志区空白、自动停止或控制台调用后开始/停止按钮状态失步、定时开抢触发一次后按钮事件自锁（`onclick = onclick`）及倒计时动画名拼写错误（`timerPulse`）、课程列表未转义 HTML 特殊字符等问题。
3. **更新归档版 `README.md` 与脚本头注释**：清晰说明作者大四无法继续访问选课系统及归档原因，致谢社区关注，并提供面向各高校正方页面定制的 **Fork 二次开发适配指南**。

---

## 核心红线（绝不破坏当前功能）

由于无法在真实选课窗口期连线教务后端回归，以下核心抢课链路与对外契约**严格保持零行为变更**：

1. **抢课核心函数只读不动**（仅移除换课分支紧邻 `log()` 的 3 处重复手工 `addUILog` 调用，避免日志桥接修复后双倍打印）：
   - 课程与教学班检索：`isCourseCode`、`extractCourseNameFromJxbmc`、`isCourseHeadMatching`、`findMatchingCourseHeads`、`getCourseSectionFromHead`、`getTeachingRowsInCourseSection`、`expandCourseByCode`、`forceExpandTargetCourses`、`forceExpandTargetCoursesAggressive`、`isRowMatchingCourse`、`findAllTeachingClasses`、`findAllCoursesTeachingClasses`
   - 教学班解析、过滤与容量判定：`extractTeachingClassInfo`、`matchesTimeFilter`、`matchesTeacherFilter`、`matchesFilters`、`checkTeachingClassCapacity`、`checkTimeConflictWarning`
   - 退选、选课与列表刷新：`findSelectedCourseRows`、`isTeachingClassMatchingIdentifier`、`dropCourse`、`selectTeachingClass`、`refreshCourseList`、`attemptGrabSingleCourse`、`attemptGrabCourse`、`startGrabbing`、`stopGrabbing`
2. **既有 DOM 合约与公开 API 100% 兼容**：
   - 保留 `#courseGrabberUI`、`.cg-header` 及全部既有元素 ID（`cg-close-btn`、`cg-minimize-btn`、`cg-status-display`、`cg-status-text`、`cg-course-code`、`cg-course-priority`、`cg-time-filter`、`cg-teacher-filter`、`cg-replace-code`、`cg-add-course`、`cg-course-list`、`cg-schedule-time`、`cg-schedule-btn`、`cg-timer-display`、`cg-start-btn`、`cg-stop-btn`、`cg-status-btn`、`cg-debug-btn`、`cg-log-area`）。
   - 保留 `window.grab` 全量方法与属性、`window.showGrabberUI`、`window.editCourseUI`、`window.removeCourseUI`。
   - 保留 `tests/ui-control-panel-contract.test.cjs` 校验的全部 CSS 设计变量（`--cg-ink:`、`--cg-surface:`、`--cg-success:`、`--cg-warning:`、`--cg-danger:`、`@media (max-width: 520px)`、`@media (prefers-reduced-motion: reduce)`、`:focus-visible`），不引入任何外部字体、CDN 资源或构建步骤，保持 `courseGrabber.js` 单文件粘贴即用。
   - 兼容 `tests/ui-control-panel-contract.test.cjs` 的轻量 VM DOM 桩（该桩的 `classList` 仅实现 `toggle`/`contains`，元素节点未实现 `addEventListener`/`removeChild`，因此在初始化与核心交互路径上坚持属性事件绑定与防御性特性检测）。

---

## 界面与体验优化设计

### 1. 视觉与空间架构（深海战术控制台 v2.4）

- **首屏信息密度重构**：
  - **双栏紧凑主输入行**：将「课程号 / 课程名称」（`#cg-course-code`，主列）与「优先级」（`#cg-course-priority`，右列固定紧凑宽度）并排展示，并为两项配备显式微标签（`课程识别（课号/课名）`、`优先级（1最高）`），消除原先单独一行无标签裸数字 `1` 的语义不明问题。
  - **折叠式高级筛选项**：将 `#cg-time-filter`、`#cg-teacher-filter`、`#cg-replace-code` 收纳进原生 `<details class="cg-advanced-details">`（「筛选与换课条件（可选）」），右侧实时显示已填写项计数角标；三个 `<input>` 始终驻留 DOM，不破坏任何 `getElementById` 读取与赋值逻辑。支持在输入框按 `Enter` 直接提交添加课程。
  - **底部常驻主控坞（Sticky Action Dock）**：将「🚀 开始抢课 / ⏹️ 停止」及「查看状态 / 调试」独立为面板底部固定操作区（`.cg-footer`），与中部可滚动内容区（`.cg-body`）分离。在 `1280×800` 常规笔记本视口下无需滚动即可随时启动或紧急停止。
- **宿主样式隔离与高对比图标**：
  - 在 `#courseGrabberUI` 声明 `color-scheme: dark`，使浏览器原生 `datetime-local` 日历图标、`number` 微调控件及滚动条自动呈现清晰浅色暗黑态；重置表单控件在正方页面 Bootstrap 3 / `zftal-ui.css` 全局规则下的 `margin`、`line-height` 与 `font`。
  - 替换深色按钮上低对比度甚至不可见的黑色/暗色 Emoji（如 `➕`、`🗑️`、`✏️`）为高对比纯文本/几何符号或内联 SVG 图标，所有指标数字、倒计时与日志时间戳统一启用 `font-variant-numeric: tabular-nums` 等宽数字对齐。
- **胶囊态最小化与视口安全拖拽**：
  - 最小化（`.cg-minimized`）不再隐藏标题变成无意义的 `112px` 空白块，而是收缩为紧凑的**实时状态胶囊**，展示状态呼吸灯与简要进度（如 `自动抢课 · 待命` 或 `抢课中 · 已选 0/2`）及还原/关闭按钮。
  - `makeDraggable()` 点击 `.cg-controls` 按钮时不触发拖拽；优先使用 `document.addEventListener` 避免覆盖宿主页面 `jquery.dragsort.js` 的 `document.onmousemove`；拖拽坐标限制在视口可见边界内，防止面板被拖出屏幕外无法找回。

### 2. UI 绑定层缺陷修复与交互闭环

1. **顶部战术仪表盘与按钮状态同步（`updateStatusDisplay`）**：
   - 在保留 `#cg-status-text` 的同时，在状态区并列展示 **轮询次数（`attemptCount`）**、**监控中（`activeCourses.size`）**、**已选成功（`selectedCourses.size`）** 三项实时指标（兑现 `README.md` 既有描述）。
   - 在 `updateStatusDisplay()` 中统一同步 `#cg-start-btn.disabled = isRunning || isScheduled` 与 `#cg-stop-btn.disabled = !isRunning`，彻底解决自动停机（全部选上/达到上限/全部冲突）或控制台调用 `grab.start()`/`grab.stop()` 后 UI 按钮卡死失步的问题。
2. **课程卡片安全渲染、实时状态角标与行内编辑（`updateCourseList` / `editCourseUI`）**：
   - 新增 `escapeHtml()` 对课程号/课程名、过滤词、替换课程号做完整 HTML 转义，防止含 `<`、`>`、`&`、`"` 的课程名破坏面板 DOM 或引发注入。
   - 每张课程卡片动态显示当前运行态徽章（`待启动` / `监控中` / `选课中` / `已选上` / `时间冲突` / `失败停用`）。
   - 将 `window.editCourseUI(index)` 升级为卡片**行内编辑表单**（一次即可修改优先级、时间过滤、教师过滤、替换课程，点击保存或取消立即生效；仅在无 UI 容器挂载且存在 `prompt` 时保留 `prompt` 回退）。
   - 当 `isRunning` 为 `true` 时，通过 UI 添加、编辑或删除课程同步更新 `activeCourses`、`courseStates` 与 `click2expend_enabled`（若删空活跃课程则自动调用 `stopGrabbing()`；若在定时等待期删空课程则自动取消定时），兑现运行中动态增删课程能力。
3. **运行日志桥接修复、连续重复折叠（`×N`）与一键清空**：
   - 修复 `interceptLogs()`：改为通过 IIFE 内部回调钩子 `uiLogHook` 在 `log()` 执行时同步推送至 `addUILog()`，同时保留 `window.log = log` 兼容外部调用；移除换课与定时分支中紧挨 `log()` 的 6 处冗余手工 `addUILog` 调用，消除重复输出。
   - 在 `addUILog()` 中对连续相同消息及连续无事件轮询心跳（`第 N 次尝试抢课 (活跃课程: M)`）执行就地折叠更新并递增 `×N` 计数徽章，避免每秒轮询日志冲刷掉关键的跳过、余量与冲突记录；在日志标题栏增加「清空」按钮，并对超 100 条裁剪逻辑做 DOM 方法防御校验。
4. **定时开抢事件复位与动画修复**：
   - 抽出统一的 `handleScheduleSubmit` 处理函数，修复 `setScheduledStart` 倒计时归零后 `onclick = onclick` 导致按钮永久绑定在 `cancelScheduledStart` 的缺陷；统一初始与复位按钮文案为 `⏰ 设置`；为 `#cg-schedule-time` 增加 `step="1"` 支持秒级定时；将 `updateCountdown` 最后 10 秒动画名修正为已定义的 `cg-timer-pulse` 并在复位时清除行内 `style.animation`。

### 3. 归档版 README 与二次开发指引

- 在 `README.md` 顶部徽章区增加 `status-archived` 徽章，并在首屏醒目位置新增 **📌 仓库归档说明（Archive Notice）**：诚恳说明作者已大四、后续无法访问学校选课系统进行测试与维护，因此归档本仓库，感谢上千 Star 的支持，并引导大家 Fork 开发。
- 将原「贡献指南（欢迎提交 Issue 和 PR）」改造为 **🍴 Fork 与各校选课系统二次开发指南**：列出 `courseGrabber.js` 中各高校正方系统最常出现差异的 5 个 DOM 适配切入点（课程头检索、教学班字段提取、余量判定、选退课弹窗确认、列表刷新方式）及本地自测命令（`node --check`、`node --test` 与本地 HTML 夹具验证），同步清理引导向已归档上游仓库提 Issue 的旧提示，并更新 `courseGrabber.js` 首行维护状态注释。
