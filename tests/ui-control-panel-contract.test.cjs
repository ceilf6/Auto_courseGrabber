const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(
  path.join(__dirname, "..", "courseGrabber.js"),
  "utf8",
);

const requiredIds = [
  "cg-close-btn",
  "cg-minimize-btn",
  "cg-status-text",
  "cg-course-code",
  "cg-course-list",
  "cg-schedule-time",
  "cg-start-btn",
  "cg-stop-btn",
  "cg-log-area",
];

function createClassList() {
  const values = new Set();

  return {
    toggle(name) {
      values.has(name) ? values.delete(name) : values.add(name);
    },
    contains(name) {
      return values.has(name);
    },
  };
}

function createDocument() {
  const elements = new Map();
  const makeElement = () => {
    const element = {
      children: [],
      style: {},
      classList: createClassList(),
      value: "",
      textContent: "",
      disabled: false,
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      querySelector(selector) {
        return selector === ".cg-header" ? makeElement() : null;
      },
    };

    Object.defineProperty(element, "id", {
      get() {
        return this._id;
      },
      set(value) {
        this._id = value;
        elements.set(value, this);
      },
    });
    Object.defineProperty(element, "innerHTML", {
      get() {
        return this._innerHTML || "";
      },
      set(value) {
        this._innerHTML = value;
        for (const [, id] of value.matchAll(/id=["']([^"']+)["']/g)) {
          if (!elements.has(id)) {
            const child = makeElement();
            child.id = id;
          }
        }
      },
    });

    return element;
  };

  return {
    readyState: "complete",
    head: makeElement(),
    body: makeElement(),
    createElement: makeElement,
    getElementById(id) {
      return elements.get(id) || null;
    },
    addEventListener() {},
  };
}

test("UI 保留业务代码依赖的 DOM 合约", () => {
  assert.ok(source.includes('ui.id = "courseGrabberUI"'));

  for (const id of requiredIds) {
    assert.match(source, new RegExp(`id=["']${id}["']`));
  }

  for (const selector of [
    ".cg-header",
    "window.showGrabberUI",
    "window.editCourseUI",
    "window.removeCourseUI",
  ]) {
    assert.ok(source.includes(selector), `缺少 ${selector}`);
  }
});

test("UI 使用可访问的响应式考场控制台样式", () => {
  for (const token of [
    "--cg-ink:",
    "--cg-surface:",
    "--cg-success:",
    "--cg-warning:",
    "--cg-danger:",
    "@media (max-width: 520px)",
    "@media (prefers-reduced-motion: reduce)",
    ":focus-visible",
  ]) {
    assert.ok(source.includes(token), `缺少 ${token}`);
  }

  assert.doesNotMatch(source, /#667eea|#764ba2/);
});

test("UI 注入后仍可添加课程、最小化和关闭", () => {
  const document = createDocument();
  const window = { document, alert() {} };

  vm.runInNewContext(source, {
    window,
    document,
    console: { log() {}, warn() {}, error() {} },
    setInterval: () => 1,
    clearInterval() {},
    alert() {},
    Date,
    Math,
    Array,
    Object,
    String,
    Number,
    RegExp,
    JSON,
    Set,
    Map,
  });

  const ui = document.getElementById("courseGrabberUI");
  const addCourse = document.getElementById("cg-add-course");
  const courseCode = document.getElementById("cg-course-code");
  const courseList = document.getElementById("cg-course-list");
  const minimize = document.getElementById("cg-minimize-btn");
  const close = document.getElementById("cg-close-btn");

  assert.ok(ui);
  assert.ok(addCourse);
  assert.ok(courseCode);
  assert.ok(courseList);

  courseCode.value = "CS101";
  addCourse.onclick();
  assert.match(courseList.innerHTML, /CS101/);

  minimize.onclick();
  assert.ok(ui.classList.contains("cg-minimized"));

  close.onclick();
  assert.equal(ui.style.display, "none");
});


const VOID_TAGS = new Set(["INPUT", "BR", "HR", "IMG", "META", "LINK", "PATH", "CIRCLE", "RECT", "LINE", "POLYLINE", "POLYGON"]);
function decodeHtmlEntities(str) {
return String(str)
.replace(/&lt;/g, "<")
.replace(/&gt;/g, ">")
.replace(/&quot;/g, '"')
.replace(/&#39;/g, "'")
.replace(/&amp;/g, "&");
}
function parseAttributes(attrString) {
const attrs = {};
const attrRegex = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>/]+)))?/g;
for (const match of attrString.matchAll(attrRegex)) {
const name = match[1];
const rawVal = match[2] ?? match[3] ?? match[4] ?? "";
attrs[name] = decodeHtmlEntities(rawVal);
}
return attrs;
}
function matchesCompoundSelector(el, compound) {
if (!el || el.nodeType !== 1) return false;
if (compound === "*") return true;
let rest = compound;
const tagMatch = rest.match(/^[a-zA-Z][a-zA-Z0-9-]*/);
if (tagMatch) {
if (el.tagName !== tagMatch[0].toUpperCase()) return false;
rest = rest.slice(tagMatch[0].length);
}
const tokenRegex = /#([a-zA-Z0-9_-]+)|\.([a-zA-Z0-9_-]+)|\[([a-zA-Z0-9_:-]+)(?:([*^]?=)(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g;
let matchedLen = 0;
for (const m of rest.matchAll(tokenRegex)) {
matchedLen += m[0].length;
if (m[1]) {
if (el.id !== m[1]) return false;
} else if (m[2]) {
const classes = String(el.className || "").split(/\s+/).filter(Boolean);
if (!classes.includes(m[2])) return false;
} else if (m[3]) {
const attrName = m[3];
const op = m[4];
const expected = m[5] ?? m[6] ?? m[7] ?? "";
const hasPropHandler = attrName === "onclick" && typeof el.onclick === "function";
const actual = el.getAttribute(attrName);
if (!op) {
if (actual === null && !hasPropHandler) return false;
} else {
const strActual = actual === null ? "" : String(actual);
if (op === "=" && strActual !== expected) return false;
if (op === "*=" && !strActual.includes(expected)) return false;
if (op === "^=" && !strActual.startsWith(expected)) return false;
}
}
}
return matchedLen === rest.length;
}
function matchesSingleSelector(el, selector) {
const parts = selector.trim().split(/\s+/).filter(Boolean);
if (parts.length === 0) return false;
if (!matchesCompoundSelector(el, parts[parts.length - 1])) return false;
let current = el.parentElement;
for (let i = parts.length - 2; i >= 0; i--) {
while (current && !matchesCompoundSelector(current, parts[i])) {
current = current.parentElement;
}
if (!current) return false;
current = current.parentElement;
}
return true;
}
function createInteractiveHarness({ initialReadyState = "complete" } = {}) {
const elementsById = new Map();
let nowMs = Date.parse("2026-12-18T12:00:00Z");
let nextTimerId = 1;
const timers = new Map();
const alerts = [];
let confirmCalls = 0;
let promptCalls = 0;
class RichClassList {
constructor(owner) {
this.owner = owner;
}
_set() {
return new Set(String(this.owner._className || "").split(/\s+/).filter(Boolean));
}
_sync(set) {
this.owner._className = Array.from(set).join(" ");
}
add(...names) {
const s = this._set();
names.forEach((n) => s.add(n));
this._sync(s);
}
remove(...names) {
const s = this._set();
names.forEach((n) => s.delete(n));
this._sync(s);
}
toggle(name) {
const s = this._set();
if (s.has(name)) {
s.delete(name);
this._sync(s);
return false;
}
s.add(name);
this._sync(s);
return true;
}
contains(name) {
return this._set().has(name);
}
}
class MockTextNode {
constructor(text) {
this.nodeType = 3;
this.text = text;
this.parentElement = null;
}
get textContent() {
return this.text;
}
set textContent(v) {
this.text = String(v);
}
}
class MockElement {
constructor(tagName = "DIV", attrs = {}) {
this.nodeType = 1;
this.tagName = String(tagName).toUpperCase();
this.attrs = { ...attrs };
this._id = attrs.id || "";
this._className = attrs.class || "";
this.style = {};
this.classList = new RichClassList(this);
this.value = attrs.value !== undefined ? attrs.value : "";
this.disabled = Object.prototype.hasOwnProperty.call(attrs, "disabled");
this.children = [];
this._nodes = [];
this.parentElement = null;
this.onclick = null;
this.onkeydown = null;
this.oninput = null;
this.onmousedown = null;
this.clicked = false;
this.clickCount = 0;
this.scrollTop = 0;
this.scrollHeight = 0;
this.offsetTop = 20;
this.offsetLeft = 800;
this.offsetWidth = 440;
this.offsetHeight = 680;
this.offsetParent = {};
this.validity = { badInput: false };
this._innerHTML = "";
if (this._id) {
elementsById.set(this._id, this);
}
}
get id() {
return this._id;
}
set id(val) {
if (this._id && elementsById.get(this._id) === this) {
elementsById.delete(this._id);
}
this._id = String(val || "");
this.attrs.id = this._id;
if (this._id) {
elementsById.set(this._id, this);
}
}
get className() {
return this._className;
}
set className(val) {
this._className = String(val || "");
this.attrs.class = this._className;
}
get firstChild() {
return this.children[0] || null;
}
get lastChild() {
return this.children[this.children.length - 1] || null;
}
get textContent() {
if (this.tagName === "INPUT") return "";
return this._nodes.map((n) => n.textContent).join("");
}
set textContent(val) {
this._unregisterSubtreeIds();
this.children = [];
this._nodes = val === "" || val == null ? [] : [new MockTextNode(String(val))];
this._innerHTML = String(val == null ? "" : val);
}
_unregisterSubtreeIds() {
for (const child of this.children) {
if (child._id && elementsById.get(child._id) === child) {
elementsById.delete(child._id);
}
child._unregisterSubtreeIds();
}
}
get innerHTML() {
return this._innerHTML;
}
set innerHTML(html) {
const str = String(html == null ? "" : html);
this._unregisterSubtreeIds();
this.children = [];
this._nodes = [];
this._innerHTML = str;
if (!str) return;
const stack = [this];
const tokenRe = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>|([^<]+)/g;
for (const m of str.matchAll(tokenRe)) {
if (m[0].startsWith("<!--")) continue;
const current = stack[stack.length - 1];
if (m[4] !== undefined) {
const txt = decodeHtmlEntities(m[4]);
current._nodes.push(new MockTextNode(txt));
} else {
const isClosing = m[1] === "/";
const tag = m[2].toUpperCase();
const rawAttrs = m[3] || "";
const selfClosing = /\/\s*$/.test(rawAttrs) || VOID_TAGS.has(tag);
if (isClosing) {
if (stack.length > 1 && stack[stack.length - 1].tagName === tag) {
stack.pop();
}
} else {
const attrs = parseAttributes(rawAttrs);
const child = new MockElement(tag, attrs);
child.parentElement = current;
current.children.push(child);
current._nodes.push(child);
if (!selfClosing) {
stack.push(child);
}
}
}
}
}
appendChild(child) {
if (child.parentElement) {
child.parentElement.removeChild(child);
}
child.parentElement = this;
this.children.push(child);
this._nodes.push(child);
if (child._id) {
elementsById.set(child._id, child);
}
return child;
}
removeChild(child) {
const idx = this.children.indexOf(child);
if (idx !== -1) {
this.children.splice(idx, 1);
}
const nIdx = this._nodes.indexOf(child);
if (nIdx !== -1) {
this._nodes.splice(nIdx, 1);
}
if (child._id && elementsById.get(child._id) === child) {
elementsById.delete(child._id);
}
if (child._unregisterSubtreeIds) {
child._unregisterSubtreeIds();
}
child.parentElement = null;
return child;
}
getAttribute(name) {
if (name === "id") return this._id || null;
if (name === "class") return this._className || null;
return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
}
setAttribute(name, val) {
const str = String(val);
this.attrs[name] = str;
if (name === "id") this.id = str;
if (name === "class") this._className = str;
if (name === "value") this.value = str;
}
click() {
this.clicked = true;
this.clickCount += 1;
if (typeof this.onclick === "function") {
this.onclick({ target: this, preventDefault() {}, stopPropagation() {} });
}
}
matches(selector) {
const groups = String(selector || "").split(",").map((s) => s.trim()).filter(Boolean);
return groups.some((g) => matchesSingleSelector(this, g));
}
closest(selector) {
let cur = this;
while (cur && cur.nodeType === 1) {
if (cur.matches(selector)) return cur;
cur = cur.parentElement;
}
return null;
}
querySelectorAll(selector) {
const groups = String(selector || "").split(",").map((s) => s.trim()).filter(Boolean);
if (groups.length === 0) return [];
const results = [];
const seen = new Set();
const walk = (node) => {
for (const child of node.children) {
if (!seen.has(child) && groups.some((g) => matchesSingleSelector(child, g))) {
seen.add(child);
results.push(child);
}
walk(child);
}
};
walk(this);
return results;
}
querySelector(selector) {
return this.querySelectorAll(selector)[0] || null;
}
}
const head = new MockElement("HEAD");
const body = new MockElement("BODY");
const searchBtn = new MockElement("BUTTON", { onclick: "searchCourses()" });
searchBtn.textContent = "查询";
body.appendChild(searchBtn);
const docListeners = new Map();
const document = {
readyState: initialReadyState,
head,
body,
onmousemove: null,
onmouseup: null,
createElement(tag) {
return new MockElement(tag);
},
getElementById(id) {
return head.querySelector(`#${id}`) || body.querySelector(`#${id}`) || elementsById.get(id) || null;
},
querySelectorAll(selector) {
return body.querySelectorAll(selector);
},
querySelector(selector) {
return body.querySelector(selector);
},
addEventListener(type, fn) {
if (!docListeners.has(type)) docListeners.set(type, new Set());
docListeners.get(type).add(fn);
},
removeEventListener(type, fn) {
if (docListeners.has(type)) docListeners.get(type).delete(fn);
},
};
function dispatchDocumentEvent(type, event = {}) {
const set = docListeners.get(type);
if (set) {
for (const fn of Array.from(set)) {
fn(event);
}
}
}
function FakeDate(...args) {
if (!new.target) {
return new Date(nowMs).toString();
}
if (args.length === 0) {
return new Date(nowMs);
}
return new Date(...args);
}
FakeDate.now = () => nowMs;
FakeDate.parse = Date.parse;
FakeDate.UTC = Date.UTC;
FakeDate.prototype = Date.prototype;
function setTimeoutFn(cb, ms = 0) {
const id = nextTimerId++;
timers.set(id, { id, cb, dueAt: nowMs + Math.max(0, Number(ms) || 0), interval: null });
return id;
}
function clearTimeoutFn(id) {
timers.delete(id);
}
function setIntervalFn(cb, ms = 0) {
const step = Math.max(1, Number(ms) || 1);
const id = nextTimerId++;
timers.set(id, { id, cb, dueAt: nowMs + step, interval: step });
return id;
}
function clearIntervalFn(id) {
timers.delete(id);
}
async function advanceTime(deltaMs) {
const targetMs = nowMs + deltaMs;
let guard = 0;
while (guard++ < 50000) {
let earliest = null;
for (const task of timers.values()) {
if (task.dueAt <= targetMs) {
if (!earliest || task.dueAt < earliest.dueAt || (task.dueAt === earliest.dueAt && task.id < earliest.id)) {
earliest = task;
}
}
}
if (!earliest) break;
nowMs = earliest.dueAt;
if (earliest.interval !== null) {
earliest.dueAt = nowMs + earliest.interval;
} else {
timers.delete(earliest.id);
}
earliest.cb();
await Promise.resolve();
await Promise.resolve();
}
nowMs = targetMs;
await Promise.resolve();
await Promise.resolve();
}
const alertFn = (msg) => {
alerts.push(String(msg));
};
const confirmFn = () => {
confirmCalls += 1;
return true;
};
const promptFn = () => {
promptCalls += 1;
return null;
};
const getComputedStyleFn = (el) => ({
display: (el && el.style && el.style.display) || "block",
visibility: (el && el.style && el.style.visibility) || "visible",
});
const window = {
document,
innerWidth: 1280,
innerHeight: 800,
alert: alertFn,
confirm: confirmFn,
prompt: promptFn,
getComputedStyle: getComputedStyleFn,
addEventListener() {},
};
const sandboxContext = {
window,
document,
console: { log() {}, warn() {}, error() {}, table() {} },
setTimeout: setTimeoutFn,
clearTimeout: clearTimeoutFn,
setInterval: setIntervalFn,
clearInterval: clearIntervalFn,
alert: alertFn,
confirm: confirmFn,
prompt: promptFn,
Date: FakeDate,
Promise,
Math,
Array,
Object,
String,
Number,
Boolean,
RegExp,
JSON,
Set,
Map,
};
function reloadScript(customSource = source) {
vm.runInNewContext(customSource, sandboxContext);
}
reloadScript();
function mountTeachingClassRow({
courseCode = "23306047",
className = "计算机控制-0001",
teacher = "【鲍向东】讲师",
timeInfo = "星期一第1-2节",
capacity = "36/50",
} = {}) {
const table = new MockElement("TABLE");
const tbody = new MockElement("TBODY");
const row = new MockElement("TR", { class: "body_tr" });
const tdCode = new MockElement("TD", { class: "kch_id" });
tdCode.textContent = courseCode;
const tdName = new MockElement("TD", { class: "jxbmc" });
tdName.textContent = className;
const tdTeacher = new MockElement("TD", { class: "jsxmzc" });
tdTeacher.textContent = teacher;
const tdTime = new MockElement("TD", { class: "sksj" });
tdTime.textContent = timeInfo;
const tdCap = new MockElement("TD", { class: "rsxx" });
tdCap.textContent = capacity;
const tdAct = new MockElement("TD", { class: "an" });
const selectBtn = new MockElement("BUTTON", { onclick: "chooseCourseZzxk()" });
selectBtn.textContent = "选课";
tdAct.appendChild(selectBtn);
row.appendChild(tdCode);
row.appendChild(tdName);
row.appendChild(tdTeacher);
row.appendChild(tdTime);
row.appendChild(tdCap);
row.appendChild(tdAct);
tbody.appendChild(row);
table.appendChild(tbody);
body.appendChild(table);
return { table, row, selectBtn };
}
function mountSelectedCourseRow({ courseCode = "23306047", courseName = "保底课程" } = {}) {
const outer = new MockElement("DIV", {
id: `right_${courseCode}`,
class: "outer_xkxx_list",
});
const h6 = new MockElement("H6");
h6.textContent = `(${courseCode})${courseName} - 2.0 学分`;
const ul = new MockElement("UL", { id: `right_ul_${courseCode}` });
const input = new MockElement("INPUT", { name: "right_kchid", value: courseCode });
const li = new MockElement("LI", { id: `right_jxb_${courseCode}`, class: "list-group-item" });
const dropBtn = new MockElement("BUTTON", { onclick: "cancelCourseZzxk()" });
dropBtn.textContent = "退选";
li.appendChild(dropBtn);
ul.appendChild(input);
ul.appendChild(li);
outer.appendChild(h6);
outer.appendChild(ul);
body.appendChild(outer);
const modal = new MockElement("DIV", { class: "bootbox", role: "dialog" });
const modalMsg = new MockElement("DIV");
modalMsg.textContent = "你是否退选该课程？";
const dropConfirmBtn = new MockElement("BUTTON", { "data-bb-handler": "ok" });
dropConfirmBtn.textContent = "确定";
modal.appendChild(modalMsg);
modal.appendChild(dropConfirmBtn);
body.appendChild(modal);
return { outer, dropBtn, modal, dropConfirmBtn };
}
return {
window,
document,
searchBtn,
advanceTime,
reloadScript,
dispatchDocumentEvent,
getNowMs: () => nowMs,
getAlerts: () => alerts,
getConfirmCalls: () => confirmCalls,
getPromptCalls: () => promptCalls,
mountTeachingClassRow,
mountSelectedCourseRow,
};
}
function mustGet(document, id) {
const el = document.getElementById(id);
assert.ok(el, `缺少必需的 DOM 节点 #${id}`);
return el;
}
function formatLocalDateTime(ms) {
const d = new Date(ms);
const pad = (n) => String(n).padStart(2, "0");
return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
test("运行日志桥接至面板、真实多轮空轮询零增长折叠并支持一键清空", async () => {
const { window, document, searchBtn, advanceTime } = createInteractiveHarness();
mustGet(document, "cg-course-code").value = "23286514";
mustGet(document, "cg-add-course").click();
mustGet(document, "cg-course-code").value = "23306050";
mustGet(document, "cg-add-course").click();
window.grab.start();
await advanceTime(3500);
assert.equal(searchBtn.clicked, true);
const logArea = mustGet(document, "cg-log-area");
assert.ok(logArea.children.length > 0, "运行日志应桥接至 #cg-log-area");
const baselineCount = logArea.children.length;
await advanceTime(4000);
assert.equal(
logArea.children.length,
baselineCount
);
const allLogTexts = logArea.children.map((c) => c.textContent);
assert.equal(
allLogTexts.some((t) => /第 \d+ 次尝试抢课/.test(t)),
false
);
assert.equal(
allLogTexts.some((t) => /×\d+/.test(t)),
true
);
const beforeSingle = logArea.children.length;
assert.equal(typeof window.log, "function");
window.log("单次外部兼容日志检查", "info");
assert.equal(logArea.children.length, beforeSingle + 1, "window.log 不应双写日志");
const clearBtn = mustGet(document, "cg-clear-log-btn");
clearBtn.click();
assert.equal(logArea.children.length, 0);
});
test("真实冲突链路、状态统计与用户敏感词输入下宿主全树扫描零自污染", async () => {
const { window, document, advanceTime, mountTeachingClassRow } = createInteractiveHarness();
const { selectBtn } = mountTeachingClassRow({
courseCode: "23306047",
className: "计算机控制-0001",
});
const hostConflictToast = document.createElement("DIV");
hostConflictToast.textContent = "所选教学班的上课时间与其他教学班有冲突";
document.body.appendChild(hostConflictToast);
mustGet(document, "cg-course-code").value = "23306047";
mustGet(document, "cg-course-priority").value = "1";
mustGet(document, "cg-add-course").click();
mustGet(document, "cg-course-code").value = "时间冲突专题 & <测试>";
mustGet(document, "cg-course-priority").value = "2";
mustGet(document, "cg-time-filter").value = "时间有冲突,上课时间与其他教学班有冲突";
mustGet(document, "cg-add-course").click();
window.log("所选教学班的上课时间与其他教学班有冲突", "warning");
window.grab.start();
await advanceTime(600);
assert.equal(selectBtn.clicked, true);
window.grab.status();
document.body.removeChild(hostConflictToast);
await advanceTime(1600);
assert.equal(
mustGet(document, "cg-course-state-0").textContent,
"排课受阻"
);
window.grab.stop();
assert.equal(
mustGet(document, "cg-course-state-0").textContent,
"排课受阻"
);
assert.equal(
mustGet(document, "cg-course-state-1").textContent,
"待启动"
);
const logAreaText = mustGet(document, "cg-log-area").textContent;
assert.ok(
logAreaText.includes("时间冲\u200B突教学班: 1个")
);
const forbiddenWarnings = [
"所选教学班的上课时间与其他教学班有冲突",
"上课时间与其他教学班有冲突",
"时间冲突",
"时间有冲突",
];
for (const el of [document.body, ...document.querySelectorAll("*")]) {
const txt = el.textContent || "";
for (const w of forbiddenWarnings) {
assert.equal(
txt.includes(w),
false,
`节点 <${el.tagName}#${el.id}> 不得包含未脱敏宿主冲突词 "${w}"`,
);
}
}
const forbiddenBtnWords = ["确定", "确认", "提交", "OK", "取消", "关闭", "选课", "退选"];
const ui = mustGet(document, "courseGrabberUI");
for (const btn of ui.querySelectorAll("button, a")) {
const txt = (btn.textContent || "").trim();
for (const word of forbiddenBtnWords) {
assert.equal(
txt.includes(word),
false,
`面板按钮 "${txt}" 不得包含宿主弹窗扫描词 "${word}"`,
);
}
}
});
test("控制台启停即时同步按钮与派生指标，运行期控制台删课自动重绘对齐卡片", () => {
const { window, document } = createInteractiveHarness();
mustGet(document, "cg-course-code").value = "C1";
mustGet(document, "cg-add-course").click();
mustGet(document, "cg-course-code").value = "C2";
mustGet(document, "cg-add-course").click();
const startBtn = mustGet(document, "cg-start-btn");
const stopBtn = mustGet(document, "cg-stop-btn");
const activeMetric = mustGet(document, "cg-metric-active");
window.grab.start();
assert.equal(startBtn.disabled, true);
assert.equal(stopBtn.disabled, false);
assert.equal(activeMetric.textContent, "2");
assert.equal(mustGet(document, "cg-course-state-0").textContent, "监控中");
window.grab.removeCourse("C1");
assert.equal(document.getElementById("cg-course-state-1"), null);
assert.match(mustGet(document, "cg-course-list").textContent, /C2/);
assert.equal(mustGet(document, "cg-course-state-0").textContent, "监控中");
assert.equal(activeMetric.textContent, "1");
window.grab.stop();
assert.equal(startBtn.disabled, false);
assert.equal(stopBtn.disabled, true);
assert.equal(activeMetric.textContent, "0");
assert.equal(mustGet(document, "cg-course-state-0").textContent, "待启动");
assert.deepEqual(window.grab.status().status.activeCourses, ["C2"]);
});
test("HTML 转义、表单原值无零宽污染、行内编辑每秒刷新不丢输入及外部静默篡改防写串", async () => {
const { window, document, advanceTime, getPromptCalls } = createInteractiveHarness();
mustGet(document, "cg-course-code").value = "A_<数据结构>";
mustGet(document, "cg-time-filter").value = "冲突测试";
mustGet(document, "cg-add-course").click();
mustGet(document, "cg-course-code").value = "B_23286514";
mustGet(document, "cg-add-course").click();
mustGet(document, "cg-course-code").value = "C_23306050";
mustGet(document, "cg-add-course").click();
const courseList = mustGet(document, "cg-course-list");
assert.match(courseList.innerHTML, /A_&lt;数据结构&gt;/);
assert.doesNotMatch(courseList.innerHTML, /<数据结构>/);
window.editCourseUI(0);
assert.equal(getPromptCalls(), 0);
mustGet(document, "cg-edit-priority-0").value = "5";
window.saveCourseEditUI(0);
assert.equal(window.grab.config.getCourses()[0].priority, 5);
assert.equal(window.grab.config.getCourses()[0].timeFilter[0], "冲突测试");
window.editCourseUI(1);
mustGet(document, "cg-edit-priority-1").value = "3";
mustGet(document, "cg-edit-time-1").value = "星期三,第3-4节";
await advanceTime(3000);
assert.equal(mustGet(document, "cg-edit-priority-1").value, "3");
assert.equal(mustGet(document, "cg-edit-time-1").value, "星期三,第3-4节");
window.saveCourseEditUI(1);
assert.equal(window.grab.config.getCourses()[1].priority, 3);
assert.deepEqual(window.grab.config.getCourses()[1].timeFilter, ["星期三", "第3-4节"]);
window.editCourseUI(1);
mustGet(document, "cg-edit-replace-1").value = "99999999";
window.grab.config.getCourses().splice(0, 1);
assert.equal(window.grab.config.getCourses().length, 2);
assert.equal(window.grab.config.getCourses()[0].code, "B_23286514");
window.saveCourseEditUI(1);
assert.equal(window.grab.config.getCourses()[1].code, "C_23306050");
assert.equal(window.grab.config.getCourses()[1].replaceCode, undefined);
window.grab.config.setCourses([
{ code: "A", priority: 1 },
{ code: "B", priority: 2 },
{ code: "C", priority: 3 },
]);
window.editCourseUI(0);
window.grab.config.getCourses().splice(1, 1);
window.removeCourseUI(1);
assert.deepEqual(
Array.from(window.grab.config.getCourses().map((c) => c.code)),
["A", "C"]
);
window.editCourseUI(0);
assert.ok(document.getElementById("cg-edit-priority-0"));
window.grab.config.setCourses([{ code: "ONLY_A", priority: 1 }]);
assert.equal(document.getElementById("cg-edit-priority-0"), null);
assert.match(courseList.textContent, /ONLY_A/);
});
test("换课全链路、跨轮重叠退选失败、debug 干扰与缺确认按钮下的分段有界收尾锁", async () => {
{
const { window, document, advanceTime, mountTeachingClassRow, mountSelectedCourseRow } =
createInteractiveHarness();
const { dropBtn, modal, dropConfirmBtn } = mountSelectedCourseRow({ courseCode: "23306047" });
const { selectBtn } = mountTeachingClassRow({ courseCode: "23286514" });
mustGet(document, "cg-course-code").value = "23286514";
mustGet(document, "cg-replace-code").value = "23306047";
mustGet(document, "cg-add-course").click();
window.grab.start();
assert.equal(dropBtn.clicked, true);
await advanceTime(100);
window.grab.stop();
assert.equal(mustGet(document, "cg-add-course").disabled, true);
await advanceTime(750); // t=850ms
assert.equal(dropConfirmBtn.clicked, true);
document.body.removeChild(modal);
await advanceTime(3000); // t=3850ms
assert.equal(selectBtn.clicked, true);
window.grab.debug("23286514");
await advanceTime(2150); // t=6000ms
assert.equal(mustGet(document, "cg-add-course").disabled, true);
window.removeCourseUI(0);
assert.equal(window.grab.config.getCourses().length, 1);
await advanceTime(3100); // t=9100ms
assert.equal(mustGet(document, "cg-add-course").disabled, false);
window.removeCourseUI(0);
assert.equal(window.grab.config.getCourses().length, 0);
}
{
const { window, document, advanceTime, getNowMs, mountTeachingClassRow, mountSelectedCourseRow } =
createInteractiveHarness();
const { outer, modal, dropConfirmBtn } = mountSelectedCourseRow({ courseCode: "23306047" });
const { selectBtn } = mountTeachingClassRow({ courseCode: "23286514" });
mustGet(document, "cg-course-code").value = "23286514";
mustGet(document, "cg-replace-code").value = "23306047";
mustGet(document, "cg-add-course").click();
window.grab.start();
await advanceTime(850); // 第 1 轮退选点确认
assert.equal(dropConfirmBtn.clicked, true);
document.body.removeChild(outer);
document.body.removeChild(modal);
await advanceTime(200); // t=1050ms，第 2 轮轮询尝试退选立即失败
window.grab.stop();
assert.equal(mustGet(document, "cg-add-course").disabled, true);
window.removeCourseUI(0);
assert.equal(window.grab.config.getCourses().length, 1);
await advanceTime(2800); // t=3850ms，第 1 轮正常进入选课点击
assert.equal(selectBtn.clicked, true);
await advanceTime(5300); // t=9150ms，有界窗口到期解锁
assert.equal(mustGet(document, "cg-add-course").disabled, false);
mustGet(document, "cg-schedule-time").value = formatLocalDateTime(getNowMs() + 10000);
mustGet(document, "cg-schedule-btn").click();
assert.equal(mustGet(document, "cg-add-course").disabled, true);
window.removeCourseUI(0);
assert.equal(window.grab.config.getCourses().length, 1);
mustGet(document, "cg-schedule-btn").click(); // 撤回定时
assert.equal(mustGet(document, "cg-add-course").disabled, false);
}
});
test("定时开抢倒计时归零自动开抢后，#cg-schedule-btn 事件正确复位可再次设定定时", async () => {
const { window, document, advanceTime, getNowMs } = createInteractiveHarness();
mustGet(document, "cg-course-code").value = "23286514";
mustGet(document, "cg-add-course").click();
const scheduleInput = mustGet(document, "cg-schedule-time");
const scheduleBtn = mustGet(document, "cg-schedule-btn");
const timerDisplay = mustGet(document, "cg-timer-display");
scheduleInput.value = formatLocalDateTime(getNowMs() + 5000);
scheduleBtn.click();
assert.equal(scheduleBtn.textContent, "⏰ 撤回");
assert.equal(timerDisplay.style.display, "block");
await advanceTime(5500);
assert.equal(timerDisplay.style.display, "none");
assert.equal(window.grab.status().status.isRunning, true);
window.grab.stop();
assert.equal(scheduleBtn.textContent, "⏰ 设定");
scheduleInput.value = formatLocalDateTime(getNowMs() + 8000);
scheduleBtn.click();
assert.equal(
timerDisplay.style.display,
"block"
);
assert.equal(scheduleBtn.textContent, "⏰ 撤回");
});
test("行内编辑未保存时统一拦截面板与控制台启动、定时设定、添加新课及切换编辑", () => {
const { window, document, getNowMs, mountSelectedCourseRow, mountTeachingClassRow } =
createInteractiveHarness();
const { dropBtn } = mountSelectedCourseRow({ courseCode: "23306047" });
mountTeachingClassRow({ courseCode: "23286514" });
mustGet(document, "cg-course-code").value = "23286514";
mustGet(document, "cg-replace-code").value = "23306047";
mustGet(document, "cg-add-course").click();
mustGet(document, "cg-course-code").value = "23306050";
mustGet(document, "cg-add-course").click();
window.editCourseUI(0);
mustGet(document, "cg-edit-replace-0").value = "";
const startBtn = mustGet(document, "cg-start-btn");
const scheduleBtn = mustGet(document, "cg-schedule-btn");
const addBtn = mustGet(document, "cg-add-course");
assert.equal(startBtn.disabled, true);
assert.equal(scheduleBtn.disabled, true);
assert.equal(addBtn.disabled, true);
startBtn.click();
assert.equal(window.grab.start(), false);
assert.equal(window.grab.status().status.isRunning, false);
assert.equal(dropBtn.clicked, false);
assert.equal(mustGet(document, "cg-edit-replace-0").value, "");
const futureStr = formatLocalDateTime(getNowMs() + 10000);
mustGet(document, "cg-schedule-time").value = futureStr;
scheduleBtn.click();
assert.equal(window.grab.schedule(futureStr), false);
assert.notEqual(mustGet(document, "cg-timer-display").style.display, "block");
const codeInput = mustGet(document, "cg-course-code");
codeInput.value = "BYPASS_COURSE";
addBtn.click();
codeInput.onkeydown({ key: "Enter", isComposing: false, keyCode: 13, preventDefault() {} });
assert.equal(window.editCourseUI(1), false);
assert.equal(window.grab.config.getCourses().length, 2);
assert.ok(document.getElementById("cg-edit-replace-0"), "编辑器应保持打开");
assert.equal(mustGet(document, "cg-edit-replace-0").value, "");
window.saveCourseEditUI(0);
assert.equal(window.grab.config.getCourses()[0].replaceCode, undefined);
assert.equal(startBtn.disabled, false);
assert.equal(addBtn.disabled, false);
assert.equal(window.grab.schedule(futureStr), true);
assert.equal(mustGet(document, "cg-timer-display").style.display, "block");
window.grab.cancelSchedule();
window.grab.start();
assert.equal(window.grab.status().status.isRunning, true);
assert.equal(dropBtn.clicked, false);
window.grab.stop();
});
test("同一窗口重复粘贴加载脚本后重建面板绑定并淘汰旧刷新定时器", async () => {
const { window, document, advanceTime, reloadScript } = createInteractiveHarness();
mustGet(document, "cg-course-code").value = "OLD_COURSE";
mustGet(document, "cg-add-course").click();
reloadScript();
assert.equal(window.grab.config.getCourses().length, 0);
mustGet(document, "cg-course-code").value = "NEW_23286514";
mustGet(document, "cg-add-course").click();
assert.equal(window.grab.config.getCourses().length, 1);
mustGet(document, "cg-start-btn").click();
assert.equal(window.grab.status().status.isRunning, true);
assert.equal(mustGet(document, "cg-stop-btn").disabled, false);
await advanceTime(2500);
assert.equal(mustGet(document, "cg-stop-btn").disabled, false);
assert.match(mustGet(document, "cg-log-area").textContent, /NEW_23286514/);
mustGet(document, "cg-stop-btn").click();
assert.equal(window.grab.status().status.isRunning, false);
assert.equal(mustGet(document, "cg-stop-btn").disabled, true);
});
test("拖拽面板结束后不清空宿主页面原有的 document.onmousemove / onmouseup 处理器", () => {
const { document, dispatchDocumentEvent } = createInteractiveHarness();
const hostMove = () => "host-move";
const hostUp = () => "host-up";
document.onmousemove = hostMove;
document.onmouseup = hostUp;
const ui = mustGet(document, "courseGrabberUI");
const header = ui.querySelector(".cg-header");
assert.ok(header && typeof header.onmousedown === "function");
header.onmousedown({ clientX: 900, clientY: 30, preventDefault() {}, target: header });
dispatchDocumentEvent("mousemove", { clientX: 700, clientY: 60, preventDefault() {} });
dispatchDocumentEvent("mouseup", {});
assert.equal(document.onmousemove, hostMove, "现代事件监听路径不得清空宿主 document.onmousemove");
assert.equal(document.onmouseup, hostUp, "现代事件监听路径不得清空宿主 document.onmouseup");
});
test("行内编辑保留显式空数组过滤器语义，且中文输入法组合态 Enter 不误触发添加课程", () => {
const globalFilterSource = source.replace(
"const GLOBAL_TIME_FILTER = [];",
'const GLOBAL_TIME_FILTER = ["星期五"];',
);
const { window, document, reloadScript } = createInteractiveHarness();
reloadScript(globalFilterSource);
const codeInput = mustGet(document, "cg-course-code");
codeInput.value = "机器学习";
codeInput.onkeydown({ key: "Enter", isComposing: true, keyCode: 13, preventDefault() {} });
codeInput.onkeydown({ key: "Enter", isComposing: false, keyCode: 229, preventDefault() {} });
assert.equal(window.grab.config.getCourses().length, 0);
assert.equal(codeInput.value, "机器学习");
codeInput.onkeydown({ key: "Enter", isComposing: false, keyCode: 13, preventDefault() {} });
assert.equal(window.grab.config.getCourses().length, 1);
assert.match(mustGet(document, "cg-course-list").textContent, /星期五 \(全局\)/);
window.grab.config.setCourses([
{ code: "EXPLICIT_NO_FILTER", priority: 1, timeFilter: [], teacherFilter: [] },
]);
window.editCourseUI(0);
mustGet(document, "cg-edit-priority-0").value = "3";
window.saveCourseEditUI(0);
const saved = window.grab.config.getCourses()[0];
assert.equal(saved.priority, 3);
assert.equal(Object.prototype.hasOwnProperty.call(saved, "timeFilter"), true);
assert.deepEqual(Array.from(saved.timeFilter), []);
assert.equal(Object.prototype.hasOwnProperty.call(saved, "teacherFilter"), true);
assert.deepEqual(Array.from(saved.teacherFilter), []);
window.grab.config.setCourses([
{
code: "COMPOUND_KEYWORD",
priority: 1,
timeFilter: ["星期一,第1-2节"],
teacherFilter: ["张三;讲师"],
},
]);
window.editCourseUI(0);
mustGet(document, "cg-edit-priority-0").value = "4";
window.saveCourseEditUI(0);
const compoundSaved = window.grab.config.getCourses()[0];
assert.equal(compoundSaved.priority, 4);
assert.deepEqual(Array.from(compoundSaved.timeFilter), ["星期一,第1-2节"]);
assert.deepEqual(Array.from(compoundSaved.teacherFilter), ["张三;讲师"]);
});
test("readyState=loading 期间重复注入与换课途中重贴脚本均保持新实例保护与跨实例冷却续期", async () => {
{
const { window, document, reloadScript, dispatchDocumentEvent, mountSelectedCourseRow } =
createInteractiveHarness({ initialReadyState: "loading" });
const { dropBtn } = mountSelectedCourseRow({ courseCode: "23306047" });
reloadScript(); // 第二次注入（仍在 loading 阶段）
document.readyState = "complete";
dispatchDocumentEvent("DOMContentLoaded");
mustGet(document, "cg-course-code").value = "23286514";
mustGet(document, "cg-replace-code").value = "23306047";
mustGet(document, "cg-add-course").click();
window.editCourseUI(0);
mustGet(document, "cg-edit-replace-0").value = "";
assert.equal(
window.grab.start(),
false
);
assert.equal(dropBtn.clicked, false);
}
{
const { window, document, advanceTime, reloadScript, mountTeachingClassRow, mountSelectedCourseRow } =
createInteractiveHarness();
const { dropBtn, modal, dropConfirmBtn } = mountSelectedCourseRow({ courseCode: "23306047" });
const { selectBtn } = mountTeachingClassRow({ courseCode: "23286514" });
mustGet(document, "cg-course-code").value = "23286514";
mustGet(document, "cg-replace-code").value = "23306047";
mustGet(document, "cg-add-course").click();
window.grab.start();
assert.equal(dropBtn.clicked, true);
await advanceTime(100);
reloadScript(); // t=100ms 重新粘贴覆盖为新实例，旧实例被 stop 但退选链路仍在途
await advanceTime(750); // t=850ms 旧实例点退选确认并续期共享锁
assert.equal(dropConfirmBtn.clicked, true);
document.body.removeChild(modal);
await advanceTime(3000); // t=3850ms 旧实例进入选课点击并将共享冷却续期至 t=8800ms
assert.equal(selectBtn.clicked, true);
await advanceTime(2150); // t=6000ms（已超过最初 4200ms，依赖旧实例续期保持锁定）
assert.equal(
mustGet(document, "cg-add-course").disabled,
true
);
await advanceTime(3100); // t=9100ms 共享冷却有界到期解锁
assert.equal(mustGet(document, "cg-add-course").disabled, false);
}
});
test("外部增删改关闭行内草稿时输出明确告警、运行与定时并存时允许撤回定时及胶囊还原视口钳制", async () => {
const { window, document, advanceTime, getNowMs, dispatchDocumentEvent } =
createInteractiveHarness();
mustGet(document, "cg-course-code").value = "23286514";
mustGet(document, "cg-replace-code").value = "23306047";
mustGet(document, "cg-add-course").click();
window.editCourseUI(0);
mustGet(document, "cg-edit-replace-0").value = "";
window.grab.addCourse("EXT_COURSE", 2);
assert.equal(document.getElementById("cg-edit-replace-0"), null);
assert.match(
mustGet(document, "cg-log-area").textContent,
/检测到课程列表已被外部修改，已关闭未保存的行内编辑/,
);
assert.equal(mustGet(document, "cg-start-btn").disabled, false);
mustGet(document, "cg-clear-log-btn").click();
window.editCourseUI(0);
window.grab.config.getCourses().push({ code: "SILENT_EXT", priority: 3 });
await advanceTime(1000);
assert.match(
mustGet(document, "cg-log-area").textContent,
/检测到课程列表已被外部修改，已关闭未保存的行内编辑/,
);
assert.equal(mustGet(document, "cg-start-btn").disabled, false);
const futureStr = formatLocalDateTime(getNowMs() + 5000);
assert.equal(window.grab.schedule(futureStr), true);
window.grab.start();
assert.equal(window.grab.status().status.isRunning, true);
const scheduleBtn = mustGet(document, "cg-schedule-btn");
assert.equal(scheduleBtn.textContent, "⏰ 撤回");
assert.equal(scheduleBtn.disabled, false);
scheduleBtn.click(); // 撤回定时
window.grab.stop();
await advanceTime(6000);
assert.equal(window.grab.status().status.isRunning, false);
const ui = mustGet(document, "courseGrabberUI");
const minBtn = mustGet(document, "cg-minimize-btn");
const header = ui.querySelector(".cg-header");
minBtn.click(); // 进入胶囊最小化态
ui.offsetWidth = 170;
ui.offsetHeight = 46;
header.onmousedown({ clientX: 820, clientY: 30, preventDefault() {}, target: header });
dispatchDocumentEvent("mousemove", { clientX: 1250, clientY: 790, preventDefault() {} });
dispatchDocumentEvent("mouseup", {});
ui.offsetWidth = 428;
ui.offsetHeight = 680;
minBtn.click(); // 还原完整面板
assert.ok(parseInt(ui.style.left, 10) <= 1280 - 428 - 8, `还原后 left(${ui.style.left}) 应钳制在视口内`);
assert.ok(parseInt(ui.style.top, 10) <= 800 - 680 - 8, `还原后 top(${ui.style.top}) 应按完整高度钳制在视口内`);
});
test("面板挂载前注册定时与宿主删面板重建均可撤回、全局过滤器原地修改即时同步且无优先级课程保持原字段缺失", async () => {
const { window, document, advanceTime, getNowMs, dispatchDocumentEvent } =
createInteractiveHarness({ initialReadyState: "loading" });
window.grab.config.setCourses([{ code: "PRE_MOUNT_COURSE" }]); // 不带 priority
const futureStr = formatLocalDateTime(getNowMs() + 5000);
assert.equal(window.grab.schedule(futureStr), true);
document.readyState = "complete";
dispatchDocumentEvent("DOMContentLoaded");
const scheduleBtn = mustGet(document, "cg-schedule-btn");
const timerDisplay = mustGet(document, "cg-timer-display");
assert.equal(scheduleBtn.textContent, "⏰ 撤回");
assert.equal(timerDisplay.style.display, "block");
assert.equal(mustGet(document, "cg-schedule-time").value, futureStr, "挂载前注册的定时应回填时间输入框");
assert.match(mustGet(document, "cg-log-area").textContent, /定时开抢已设置/);
scheduleBtn.click(); // 通过面板撤回
assert.equal(scheduleBtn.textContent, "⏰ 设定");
assert.equal(timerDisplay.style.display, "none");
await advanceTime(6000);
assert.equal(window.grab.status().status.isRunning, false);
const futureStr2 = formatLocalDateTime(getNowMs() + 5000);
assert.equal(window.grab.schedule(futureStr2), true);
const detachedUi = mustGet(document, "courseGrabberUI");
detachedUi.parentElement.removeChild(detachedUi);
window.showGrabberUI();
assert.equal(
document.head.children.filter((el) => el.id === "courseGrabberUIStyle").length,
1
);
const rebuiltScheduleBtn = mustGet(document, "cg-schedule-btn");
assert.equal(rebuiltScheduleBtn.textContent, "⏰ 撤回");
rebuiltScheduleBtn.click();
await advanceTime(6000);
assert.equal(window.grab.status().status.isRunning, false);
window.editCourseUI(0);
mustGet(document, "cg-edit-teacher-0").value = "王教授";
window.saveCourseEditUI(0);
const noPrioCourse = window.grab.config.getCourses()[0];
assert.equal(Object.prototype.hasOwnProperty.call(noPrioCourse, "priority"), false);
assert.deepEqual(Array.from(noPrioCourse.teacherFilter), ["王教授"]);
window.grab.config.setCourses([{ code: "INHERIT_GLOBAL", priority: 1 }]);
assert.match(mustGet(document, "cg-course-list").textContent, /不限教学班时间与教师/);
window.grab.config.getGlobalTimeFilter().push("星期五");
await advanceTime(1000);
assert.match(mustGet(document, "cg-course-list").textContent, /星期五 \(全局\)/);
window.editCourseUI(0);
mustGet(document, "cg-edit-replace-0").value = "DRAFT_REPLACE";
window.grab.config.getGlobalTeacherFilter().push("李讲师");
await advanceTime(1000);
assert.match(mustGet(document, "cg-course-filter-box-0").textContent, /李讲师 \(全局\)/);
assert.equal(mustGet(document, "cg-edit-replace-0").value, "DRAFT_REPLACE");
window.cancelCourseEditUI();
});
test("面板重建保留未保存换课草稿与启动保护、undefined/null/空数组筛选语义严格对齐核心及优先级正整数校验", async () => {
const { window, document, getAlerts, advanceTime } = createInteractiveHarness();
const alerts = getAlerts();
window.grab.config.getGlobalTimeFilter().push("星期四");
window.grab.config.getGlobalTeacherFilter().push("赵教授");
window.grab.config.setCourses([
{ code: "SWAP_GUARD", priority: 1, replaceCode: "KEEP_OLD_COURSE" },
]);
window.editCourseUI(0);
mustGet(document, "cg-edit-replace-0").value = "";
const oldPanel = mustGet(document, "courseGrabberUI");
oldPanel.parentElement.removeChild(oldPanel);
window.showGrabberUI();
assert.equal(
mustGet(document, "cg-edit-replace-0").value,
""
);
assert.equal(mustGet(document, "cg-start-btn").disabled, true);
assert.equal(
window.grab.start(),
false
);
assert.equal(window.grab.status().status.isRunning, false);
assert.equal(window.saveCourseEditUI(0), true);
assert.equal(
Object.prototype.hasOwnProperty.call(
window.grab.config.getCourses()[0],
"replaceCode",
),
false
);
window.editCourseUI(0);
mustGet(document, "cg-edit-replace-0").value = "STALE_DRAFT";
const panel2 = mustGet(document, "courseGrabberUI");
panel2.parentElement.removeChild(panel2);
window.grab.config.getCourses()[0].priority = 9;
window.showGrabberUI();
assert.equal(document.getElementById("cg-inline-editor-0"), null);
assert.match(
mustGet(document, "cg-log-area").textContent,
/检测到课程配置已被外部修改，已关闭未保存的行内编辑草稿/,
);
window.grab.config.setCourses([
{ code: "FILTER_SEMANTICS", priority: 1, timeFilter: undefined, teacherFilter: null },
]);
await advanceTime(1000);
const listEl = mustGet(document, "cg-course-list");
assert.match(listEl.textContent, /星期四 \(全局\)/);
assert.match(listEl.textContent, /赵教授 \(全局\)/);
const liveCourse = window.grab.config.getCourses()[0];
liveCourse.timeFilter = [];
liveCourse.teacherFilter = [];
await advanceTime(1000);
assert.match(listEl.textContent, /不限教学班时间与教师/);
liveCourse.timeFilter = undefined;
liveCourse.teacherFilter = null;
await advanceTime(1000);
assert.match(listEl.textContent, /星期四 \(全局\)/);
assert.match(listEl.textContent, /赵教授 \(全局\)/);
mustGet(document, "cg-course-code").value = "BAD_PRIO_ADD";
for (const badVal of ["0", "-2", "1e2"]) {
const prevAlerts = alerts.length;
mustGet(document, "cg-course-priority").value = badVal;
mustGet(document, "cg-add-course").click();
assert.equal(alerts.length, prevAlerts + 1, `添加入口应拒绝无效优先级 ${badVal}`);
assert.equal(window.grab.config.getCourses().length, 1);
}
mustGet(document, "cg-course-code").value = "";
mustGet(document, "cg-course-priority").value = "1";
window.editCourseUI(0);
mustGet(document, "cg-edit-replace-0").value = "DRAFT_KEPT";
for (const badEditVal of ["1e2", "0", "-1", "2.5"]) {
mustGet(document, "cg-edit-priority-0").value = badEditVal;
assert.equal(window.saveCourseEditUI(0), false, `行内保存应拒绝无效优先级 ${badEditVal}`);
assert.equal(liveCourse.priority, 1);
assert.equal(liveCourse.replaceCode, undefined);
assert.equal(mustGet(document, "cg-edit-replace-0").value, "DRAFT_KEPT");
}
mustGet(document, "cg-edit-priority-0").value = "3";
assert.equal(window.saveCourseEditUI(0), true);
assert.equal(liveCourse.priority, 3);
assert.equal(liveCourse.replaceCode, "DRAFT_KEPT");
});
test("离树直接保存拒绝误清空、同卡片重复编辑保留草稿、禁止主动清空已有优先级及 number badInput 拦截", () => {
const { window, document, getAlerts, getPromptCalls } = createInteractiveHarness();
const alerts = getAlerts();
window.grab.config.setCourses([
{
code: "COURSE_P3",
priority: 3,
replaceCode: "KEEP_REPLACE",
timeFilter: ["星期一"],
teacherFilter: ["张教授"],
},
{ code: "COURSE_P2", priority: 2 },
{ code: "COURSE_P1", priority: 1 },
]);
assert.equal(window.editCourseUI(0), true);
mustGet(document, "cg-edit-replace-0").value = "";
assert.equal(mustGet(document, "cg-edit-btn-0").disabled, true);
assert.equal(window.editCourseUI(0), false);
assert.equal(mustGet(document, "cg-edit-replace-0").value, "");
assert.equal(window.grab.start(), false);
const detached = mustGet(document, "courseGrabberUI");
detached.parentElement.removeChild(detached);
assert.equal(window.saveCourseEditUI(0), false);
assert.equal(window.editCourseUI(0), false);
assert.equal(getPromptCalls(), 0);
const c0 = window.grab.config.getCourses()[0];
assert.equal(c0.priority, 3);
assert.equal(c0.replaceCode, "KEEP_REPLACE");
assert.deepEqual(Array.from(c0.timeFilter), ["星期一"]);
assert.deepEqual(Array.from(c0.teacherFilter), ["张教授"]);
assert.equal(window.grab.start(), false);
window.showGrabberUI();
assert.equal(mustGet(document, "cg-edit-replace-0").value, "");
window.cancelCourseEditUI();
assert.equal(window.editCourseUI(1), true);
mustGet(document, "cg-edit-priority-1").value = "";
const prevAlertCount = alerts.length;
assert.equal(window.saveCourseEditUI(1), false);
assert.equal(alerts.length, prevAlertCount + 1);
assert.equal(window.grab.config.getCourses()[1].priority, 2);
window.cancelCourseEditUI();
mustGet(document, "cg-course-code").value = "BAD_NUM_ADD";
const addPrioInput = mustGet(document, "cg-course-priority");
addPrioInput.value = "";
addPrioInput.validity.badInput = true;
const beforeAddAlerts = alerts.length;
mustGet(document, "cg-add-course").click();
assert.equal(alerts.length, beforeAddAlerts + 1, "添加入口必须拦截 validity.badInput");
assert.equal(window.grab.config.getCourses().length, 3);
addPrioInput.validity.badInput = false;
mustGet(document, "cg-course-code").value = "";
window.grab.config.setCourses([{ code: "NO_PRIO_INIT" }]);
assert.equal(window.editCourseUI(0), true);
const editPrioInput = mustGet(document, "cg-edit-priority-0");
editPrioInput.value = "";
editPrioInput.validity.badInput = true;
mustGet(document, "cg-edit-teacher-0").value = "陈教授";
const beforeEditAlerts = alerts.length;
assert.equal(window.saveCourseEditUI(0), false);
assert.equal(alerts.length, beforeEditAlerts + 1);
assert.equal(window.grab.config.getCourses()[0].teacherFilter, undefined);
editPrioInput.validity.badInput = false;
assert.equal(window.saveCourseEditUI(0), true);
assert.equal(
Object.prototype.hasOwnProperty.call(window.grab.config.getCourses()[0], "priority"),
false,
);
assert.deepEqual(Array.from(window.grab.config.getCourses()[0].teacherFilter), ["陈教授"]);
});
test("重贴脚本后旧启动/定时引用彻底失效、跨索引误保存不丢草稿、仅移除单个输入框或编辑区均可自愈恢复", async () => {
const { window, document, advanceTime, getNowMs, reloadScript, mountTeachingClassRow, mountSelectedCourseRow } = createInteractiveHarness();
const { dropBtn } = mountSelectedCourseRow({ courseCode: "23306047" });
const { selectBtn } = mountTeachingClassRow({ courseCode: "23286514" });
window.grab.config.setCourses([
{ code: "23286514", priority: 1, replaceCode: "23306047" },
]);
const oldGrab = window.grab;
const oldStart = window.grab.start;
const oldSchedule = window.grab.schedule;
const oldDebug = window.grab.debug;
const oldShow = window.showGrabberUI;
const oldSave = window.saveCourseEditUI;
reloadScript();
const futureStr = formatLocalDateTime(getNowMs() + 2000);
assert.equal(oldStart(), false);
assert.equal(oldGrab.start(), false);
assert.equal(oldSchedule(futureStr), false);
assert.equal(Array.from(oldDebug()).length, 0);
assert.equal(oldShow(), false);
assert.equal(oldSave(0), false);
await advanceTime(4000);
assert.equal(dropBtn.clicked, false);
assert.equal(selectBtn.clicked, false);
assert.equal(window.grab.status().status.isRunning, false);
window.grab.config.setCourses([
{ code: "COURSE_0", priority: 1, replaceCode: "OLD_DROP_CODE" },
{ code: "COURSE_1", priority: 2 },
]);
assert.equal(window.editCourseUI(0), true);
mustGet(document, "cg-edit-replace-0").value = "";
assert.equal(window.saveCourseEditUI(1), false);
assert.equal(window.saveCourseEditUI(-1), false);
assert.equal(window.saveCourseEditUI("0"), false);
assert.ok(document.getElementById("cg-inline-editor-0"), "当前编辑器不得被错误索引保存关闭");
assert.equal(mustGet(document, "cg-edit-replace-0").value, "");
assert.equal(window.grab.start(), false);
const singleInput = mustGet(document, "cg-edit-replace-0");
singleInput.parentElement.removeChild(singleInput);
assert.equal(document.getElementById("cg-edit-replace-0"), null);
assert.equal(window.saveCourseEditUI(0), false);
assert.equal(window.showGrabberUI(), true);
assert.equal(
mustGet(document, "cg-edit-replace-0").value,
""
);
assert.equal(window.saveCourseEditUI(0), true);
assert.equal(window.grab.config.getCourses()[0].replaceCode, undefined);
assert.equal(window.editCourseUI(0), true);
mustGet(document, "cg-edit-teacher-0").value = "周教授";
const editorBox = mustGet(document, "cg-inline-editor-0");
editorBox.parentElement.removeChild(editorBox);
assert.equal(document.getElementById("cg-inline-editor-0"), null);
await advanceTime(1000);
assert.ok(document.getElementById("cg-inline-editor-0"), "1s 巡检应自动修复缺失的行内编辑容器");
assert.equal(mustGet(document, "cg-edit-teacher-0").value, "周教授");
assert.equal(window.saveCourseEditUI(0), true);
assert.deepEqual(
Array.from(window.grab.config.getCourses()[0].teacherFilter),
["周教授"],
);
});
test("宿主通过 innerHTML 重建同 ID 编辑节点时拒绝误用旧属性保存并恢复草稿，且控制台改期同步更新时间输入框", () => {
const { window, document, getNowMs } = createInteractiveHarness();
window.grab.config.setCourses([
{ code: "INNERHTML_SWAP", priority: 1, replaceCode: "OLD_REPLACE_CODE" },
]);
assert.equal(window.editCourseUI(0), true);
const origReplaceInput = mustGet(document, "cg-edit-replace-0");
origReplaceInput.value = "";
const list = mustGet(document, "cg-course-list");
list.innerHTML = list.innerHTML;
const clonedReplaceInput = mustGet(document, "cg-edit-replace-0");
assert.notEqual(clonedReplaceInput, origReplaceInput);
assert.equal(clonedReplaceInput.value, "OLD_REPLACE_CODE");
assert.equal(
window.saveCourseEditUI(0),
false
);
assert.equal(
mustGet(document, "cg-edit-replace-0").value,
""
);
assert.equal(window.grab.start(), false);
assert.equal(window.saveCourseEditUI(0), true);
assert.equal(window.grab.config.getCourses()[0].replaceCode, undefined);
const t1 = formatLocalDateTime(getNowMs() + 60000);
const t2 = formatLocalDateTime(getNowMs() + 120000);
const scheduleInput = mustGet(document, "cg-schedule-time");
scheduleInput.value = t1;
mustGet(document, "cg-schedule-btn").click();
assert.equal(scheduleInput.value, t1);
assert.equal(window.grab.schedule(t2), true);
assert.equal(scheduleInput.value, t2, "通过控制台 grab.schedule 改期后应同步更新面板时间输入框");
window.grab.cancelSchedule();
});
test("运行中同 ID 重建主控区后可通过 showGrabberUI 恢复停止能力，且收尾冷却期间拦截立即重启并延后到期定时", async () => {
const { window, document, advanceTime, getNowMs, mountTeachingClassRow, mountSelectedCourseRow } = createInteractiveHarness();
window.grab.config.setCourses([{ code: "STOP_REBIND_TEST", priority: 1 }]);
assert.equal(window.grab.start(), undefined);
assert.equal(window.grab.status().status.isRunning, true);
const origStopBtn = mustGet(document, "cg-stop-btn");
const footer = document.querySelector(".cg-footer");
footer.innerHTML =
'<div class="cg-btn-group"><button id="cg-start-btn">🚀 开始抢课</button><button id="cg-stop-btn">⏹️ 停止</button></div>' +
'<div class="cg-btn-group"><button id="cg-status-btn">📊 查看状态</button><button id="cg-debug-btn">🔍 调试</button></div>';
const clonedStopBtn = mustGet(document, "cg-stop-btn");
assert.notEqual(clonedStopBtn, origStopBtn);
clonedStopBtn.click();
assert.equal(window.grab.status().status.isRunning, true);
assert.equal(window.showGrabberUI(), true);
const healedStopBtn = mustGet(document, "cg-stop-btn");
assert.equal(healedStopBtn.disabled, false);
healedStopBtn.click();
assert.equal(window.grab.status().status.isRunning, false);
const { dropBtn, modal } = mountSelectedCourseRow({ courseCode: "23306047" });
mountTeachingClassRow({ courseCode: "23286514" });
window.grab.config.setCourses([
{ code: "23286514", priority: 1, replaceCode: "23306047" },
]);
window.grab.start();
assert.equal(dropBtn.clickCount, 1);
await advanceTime(100);
window.grab.stop();
assert.equal(window.grab.status().status.isRunning, false);
assert.equal(mustGet(document, "cg-start-btn").disabled, true);
mustGet(document, "cg-start-btn").click();
assert.equal(window.grab.start(), false);
assert.equal(window.grab.status().status.isRunning, false);
assert.equal(dropBtn.clickCount, 1);
const dueInCooldown = formatLocalDateTime(getNowMs() + 1500);
assert.equal(window.grab.schedule(dueInCooldown), true);
await advanceTime(750); // t=850ms，首次退选确认完成，随后进入选课冷却窗口
if (modal.parentElement) {
modal.parentElement.removeChild(modal);
}
await advanceTime(1200); // t=2050ms，定时时间已过但仍在途收尾冷却中
assert.equal(window.grab.status().status.isRunning, false);
assert.equal(dropBtn.clickCount, 1);
await advanceTime(7500); // 冷却完全结束后，延后的定时任务自动启动（随后停机清理）
assert.equal(window.grab.status().status.isRunning, true);
window.grab.stop();
});
test("运行中到期的定时任务即时消费不在停机后误重启、核心节点移至面板外不触发递归重建且 resize 监听无泄漏", async () => {
const { window, document, advanceTime, getNowMs, mountTeachingClassRow } =
createInteractiveHarness();
const { selectBtn } = mountTeachingClassRow({ courseCode: "23286514" });
window.grab.config.setCourses([{ code: "23286514", priority: 1 }]);
assert.equal(window.grab.schedule(formatLocalDateTime(getNowMs() + 1000)), true);
window.grab.start();
assert.equal(window.grab.status().status.isRunning, true);
assert.equal(selectBtn.clickCount, 1);
await advanceTime(1100); // 跨越定时到期时刻（此时处于运行中 + 选课冷却期）
assert.equal(mustGet(document, "cg-schedule-btn").textContent, "⏰ 设定");
window.grab.stop();
assert.equal(window.grab.status().status.isRunning, false);
await advanceTime(6000); // 推进超过冷却截止时间
assert.equal(window.grab.status().status.isRunning, false);
assert.equal(selectBtn.clickCount, 1);
let addResizeCount = 0;
let removeResizeCount = 0;
window.addEventListener = (type) => {
if (type === "resize") addResizeCount += 1;
};
window.removeEventListener = (type) => {
if (type === "resize") removeResizeCount += 1;
};
window.grab.start();
assert.equal(window.grab.status().status.isRunning, true);
const strayStopBtn = mustGet(document, "cg-stop-btn");
const hostHandler = () => "host-owned";
strayStopBtn.onclick = hostHandler;
if (strayStopBtn.parentElement) {
strayStopBtn.parentElement.removeChild(strayStopBtn);
}
document.body.children.unshift(strayStopBtn);
strayStopBtn.parentElement = document.body;
assert.equal(window.showGrabberUI(), true);
assert.equal(document.getElementById("cg-stop-btn"), strayStopBtn, "全局 getElementById 按文档顺序仍命中面板外前置节点");
assert.equal(strayStopBtn.onclick, hostHandler, "重建不得覆盖面板外同 ID 节点的 onclick 处理器");
const panelRoot = mustGet(document, "courseGrabberUI");
const innerStopBtn = panelRoot.querySelector("#cg-stop-btn");
assert.ok(innerStopBtn && innerStopBtn !== strayStopBtn, "新面板内部应生成独立的新停止按钮");
innerStopBtn.click();
assert.equal(window.grab.status().status.isRunning, false);
panelRoot.parentElement.removeChild(panelRoot);
assert.equal(window.showGrabberUI(), true);
assert.ok(removeResizeCount >= 1 && addResizeCount >= 2, "面板重建应先解绑上一轮 resize 监听器");
});
test("定时到期与 100ms 检查间隙内停机不误重启、添加课程表单缺筛选节点时拒绝丢条件并恢复草稿、离树编辑不落入旧 prompt", async () => {
const { window, document, advanceTime, getNowMs, getPromptCalls, mountTeachingClassRow } =
createInteractiveHarness();
const { selectBtn } = mountTeachingClassRow({ courseCode: "23286514" });
window.grab.config.setCourses([{ code: "23286514", priority: 1 }]);
const subTickIso = new Date(getNowMs() + 1050).toISOString();
assert.equal(window.grab.schedule(subTickIso), true);
window.grab.start();
assert.equal(window.grab.status().status.isRunning, true);
const clicksBeforeStop = selectBtn.clickCount;
await advanceTime(1075);
window.grab.stop();
assert.equal(window.grab.status().status.isRunning, false);
await advanceTime(6000);
assert.equal(
window.grab.status().status.isRunning,
false
);
assert.equal(selectBtn.clickCount, clicksBeforeStop, "停机后选课按钮点击次数不得增加");
const ui = mustGet(document, "courseGrabberUI");
ui.querySelector("#cg-course-code").value = "ADD_GUARD_COURSE";
ui.querySelector("#cg-teacher-filter").value = "孙教授";
const teacherInput = ui.querySelector("#cg-teacher-filter");
teacherInput.parentElement.removeChild(teacherInput);
document.body.children.unshift(teacherInput);
teacherInput.parentElement = document.body;
ui.querySelector("#cg-add-course").click();
assert.equal(
window.grab.config.getCourses().some((c) => c.code === "ADD_GUARD_COURSE"),
false
);
const repairedUi = mustGet(document, "courseGrabberUI");
assert.equal(repairedUi.querySelector("#cg-course-code").value, "ADD_GUARD_COURSE");
assert.equal(repairedUi.querySelector("#cg-teacher-filter").value, "孙教授");
repairedUi.querySelector("#cg-add-course").click();
const added = window.grab.config.getCourses().find((c) => c.code === "ADD_GUARD_COURSE");
assert.ok(added);
assert.deepEqual(Array.from(added.teacherFilter), ["孙教授"]);
window.grab.config.setCourses([
{ code: "OFFTREE_EDIT", priority: 1, timeFilter: [], teacherFilter: ["星期一,第1-2节"] },
]);
const panelToDetach = mustGet(document, "courseGrabberUI");
panelToDetach.parentElement.removeChild(panelToDetach);
assert.equal(window.editCourseUI(0), false);
assert.equal(getPromptCalls(), 0);
assert.deepEqual(Array.from(window.grab.config.getCourses()[0].timeFilter), []);
assert.deepEqual(Array.from(window.grab.config.getCourses()[0].teacherFilter), ["星期一,第1-2节"]);
});
test("Object.seal/freeze 只读课程拒绝部分写入并保留启动保护，且周期巡检与手动重建均保留未提交添加与定时草稿", async () => {
const { window, document, advanceTime, getNowMs, mountSelectedCourseRow, mountTeachingClassRow } =
createInteractiveHarness();
const { dropBtn } = mountSelectedCourseRow({ courseCode: "23306047" });
mountTeachingClassRow({ courseCode: "23286514" });
const sealed = Object.seal({ code: "23286514", priority: 1, replaceCode: "23306047" });
const frozen = Object.freeze({ code: "FROZEN_C", priority: 2 });
window.grab.config.setCourses([sealed, frozen]);
assert.equal(window.editCourseUI(0), true);
mustGet(document, "cg-edit-priority-0").value = "5";
mustGet(document, "cg-edit-replace-0").value = "";
assert.equal(window.saveCourseEditUI(0), false);
assert.equal(sealed.priority, 1);
assert.equal(sealed.replaceCode, "23306047");
assert.equal(mustGet(document, "cg-edit-replace-0").value, "");
assert.equal(window.grab.start(), false);
assert.equal(dropBtn.clickCount, 0);
window.cancelCourseEditUI();
assert.equal(window.editCourseUI(1), true);
mustGet(document, "cg-edit-priority-1").value = "4";
assert.equal(window.saveCourseEditUI(1), false);
assert.equal(frozen.priority, 2);
window.cancelCourseEditUI();
const draftFuture = formatLocalDateTime(getNowMs() + 90000);
let ui = mustGet(document, "courseGrabberUI");
ui.querySelector("#cg-course-code").value = "TICK_HEAL_COURSE";
ui.querySelector("#cg-course-priority").value = "3";
ui.querySelector("#cg-time-filter").value = "星期二";
ui.querySelector("#cg-teacher-filter").value = "何教授";
ui.querySelector("#cg-replace-code").value = "REP_1";
ui.querySelector("#cg-schedule-time").value = draftFuture;
const t1 = ui.querySelector("#cg-teacher-filter");
t1.parentElement.removeChild(t1);
await advanceTime(1000); // 1s 巡检先于提交触发 createUI 重建
ui = mustGet(document, "courseGrabberUI");
assert.equal(ui.querySelector("#cg-course-code").value, "TICK_HEAL_COURSE");
assert.equal(ui.querySelector("#cg-course-priority").value, "3");
assert.equal(ui.querySelector("#cg-time-filter").value, "星期二");
assert.equal(ui.querySelector("#cg-teacher-filter").value, "何教授");
assert.equal(ui.querySelector("#cg-replace-code").value, "REP_1");
assert.equal(ui.querySelector("#cg-schedule-time").value, draftFuture);
const t2 = ui.querySelector("#cg-time-filter");
t2.parentElement.removeChild(t2);
assert.equal(window.showGrabberUI(), true);
ui = mustGet(document, "courseGrabberUI");
assert.equal(ui.querySelector("#cg-course-code").value, "TICK_HEAL_COURSE");
assert.equal(ui.querySelector("#cg-time-filter").value, "星期二");
assert.equal(ui.querySelector("#cg-teacher-filter").value, "何教授");
});
test("原型继承 replaceCode 清空时拒绝伪删除并保持启动保护，且面板重建不丢失优先级 badInput 拦截状态", async () => {
const { window, document, getAlerts, advanceTime, mountSelectedCourseRow, mountTeachingClassRow } =
createInteractiveHarness();
const alerts = getAlerts();
const { dropBtn } = mountSelectedCourseRow({ courseCode: "23306047" });
mountTeachingClassRow({ courseCode: "23286514" });
const protoBase = { replaceCode: "23306047" };
const inheritedOnly = Object.assign(Object.create(protoBase), { code: "23286514", priority: 1 });
const ownOverInherited = Object.assign(Object.create(protoBase), {
code: "23286515",
priority: 2,
replaceCode: "OWN_TEMP",
});
window.grab.config.setCourses([inheritedOnly, ownOverInherited]);
assert.equal(window.editCourseUI(0), true);
mustGet(document, "cg-edit-replace-0").value = "";
assert.equal(window.saveCourseEditUI(0), false);
assert.equal(inheritedOnly.replaceCode, "23306047");
assert.equal(window.grab.start(), false);
assert.equal(dropBtn.clickCount, 0);
window.cancelCourseEditUI();
assert.equal(window.editCourseUI(1), true);
mustGet(document, "cg-edit-replace-1").value = "";
assert.equal(window.saveCourseEditUI(1), false);
assert.equal(ownOverInherited.replaceCode, "OWN_TEMP");
window.cancelCourseEditUI();
window.grab.config.setCourses([{ code: "NO_PRIO_BAD" }]);
let ui = mustGet(document, "courseGrabberUI");
ui.querySelector("#cg-course-code").value = "BAD_AFTER_REBUILD";
const addPrio = ui.querySelector("#cg-course-priority");
addPrio.value = "";
addPrio.validity.badInput = true;
ui.querySelector("#cg-time-filter").parentElement.removeChild(ui.querySelector("#cg-time-filter"));
await advanceTime(1000);
ui = mustGet(document, "courseGrabberUI");
const prevAlerts = alerts.length;
ui.querySelector("#cg-add-course").click();
assert.equal(alerts.length, prevAlerts + 1, "周期重建后 badInput 状态仍须拦截添加，不得静默默认 P1");
assert.equal(window.grab.config.getCourses().length, 1);
const healedAddPrio = ui.querySelector("#cg-course-priority");
healedAddPrio.value = "4";
if (typeof healedAddPrio.oninput === "function") healedAddPrio.oninput();
ui.querySelector("#cg-add-course").click();
assert.equal(window.grab.config.getCourses()[1].priority, 4);
assert.equal(window.editCourseUI(0), true);
const editPrio = mustGet(document, "cg-edit-priority-0");
editPrio.value = "";
editPrio.validity.badInput = true;
mustGet(document, "cg-edit-teacher-0").value = "白教授";
ui = mustGet(document, "courseGrabberUI");
ui.parentElement.removeChild(ui);
assert.equal(window.showGrabberUI(), true);
assert.equal(window.saveCourseEditUI(0), false);
assert.equal(window.grab.config.getCourses()[0].teacherFilter, undefined);
const healedEditPrio = mustGet(document, "cg-edit-priority-0");
assert.match(healedEditPrio.placeholder, /上次输入无效/);
healedEditPrio.onkeydown({ key: "Backspace" });
assert.equal(window.saveCourseEditUI(0), true);
assert.equal("priority" in window.grab.config.getCourses()[0], false);
assert.deepEqual(Array.from(window.grab.config.getCourses()[0].teacherFilter), ["白教授"]);
});
test("运行/定时/冷却期拦截 setCourses 保住活跃过滤条件、同引用回传不丢课，且 grab.schedule 拒绝过去时间与空队列", async () => {
const { window, document, advanceTime, getNowMs, mountTeachingClassRow, mountSelectedCourseRow } =
createInteractiveHarness();
const { selectBtn } = mountTeachingClassRow({
courseCode: "23286514",
teacher: "【李四】教授",
});
const { selectBtn: matchSelectBtn } = mountTeachingClassRow({
courseCode: "23286599",
teacher: "【王五】教授",
});
const { dropBtn } = mountSelectedCourseRow({ courseCode: "23306047" });
assert.equal(window.grab.config.setCourses([]), true);
const future5s = formatLocalDateTime(getNowMs() + 5000);
assert.equal(window.grab.schedule(future5s), false);
assert.equal(mustGet(document, "cg-add-course").disabled, false);
assert.equal(
window.grab.config.setCourses([
{
code: "23286514",
priority: 1,
timeFilter: ["星期一"],
teacherFilter: ["王教授"],
replaceCode: "23306047",
},
]),
true,
);
const sameRefList = window.grab.config.getCourses();
sameRefList[0].priority = 3;
assert.equal(window.grab.config.setCourses(sameRefList), true);
assert.equal(window.grab.config.getCourses().length, 1);
assert.equal(window.grab.config.getCourses()[0].code, "23286514");
assert.equal(window.grab.config.getCourses()[0].priority, 3);
assert.equal(window.grab.config.getCourses()[0].replaceCode, "23306047");
assert.deepEqual(Array.from(window.grab.config.getCourses()[0].teacherFilter), ["王教授"]);
const pastStr = formatLocalDateTime(getNowMs() - 5000);
assert.equal(window.grab.schedule(pastStr), false);
assert.equal(window.grab.schedule(null), false);
assert.equal(window.grab.schedule("   "), false);
await advanceTime(300);
assert.equal(window.grab.status().status.isRunning, false);
assert.equal(dropBtn.clickCount, 0);
const validFuture = formatLocalDateTime(getNowMs() + 3000);
assert.equal(window.grab.schedule(validFuture), true);
assert.equal(
window.grab.config.setCourses([{ code: "23286599", priority: 1 }]),
false
);
assert.equal(window.grab.config.getCourses()[0].code, "23286514");
assert.equal(window.grab.schedule(pastStr), false);
assert.equal(window.grab.schedule("invalid-date"), false);
assert.equal(mustGet(document, "cg-schedule-btn").textContent, "⏰ 撤回");
assert.equal(mustGet(document, "cg-schedule-time").value, validFuture);
await advanceTime(500);
assert.equal(window.grab.status().status.isRunning, false);
await advanceTime(2700);
assert.equal(window.grab.status().status.isRunning, true);
const dbg = window.grab.debug("23286514");
assert.equal(dbg.length, 1);
assert.equal(dbg[0].hasCapacity, true);
assert.equal(dbg[0].filterMatch, false);
assert.equal(selectBtn.clickCount, 0);
assert.equal(dropBtn.clickCount, 0);
assert.equal(
window.grab.config.setCourses([{ code: "23286599", priority: 1 }]),
false
);
assert.match(mustGet(document, "cg-course-list").textContent, /23286514/);
assert.doesNotMatch(mustGet(document, "cg-course-list").textContent, /23286599/);
await advanceTime(2200);
assert.equal(selectBtn.clickCount, 0);
assert.equal(dropBtn.clickCount, 0);
assert.equal(window.grab.schedule(formatLocalDateTime(getNowMs() + 5000)), false);
window.grab.stop();
assert.equal(window.grab.config.setCourses([{ code: "23286599", priority: 1 }]), true);
window.grab.start();
assert.equal(matchSelectBtn.clickCount, 1);
window.grab.stop();
assert.equal(
window.grab.config.setCourses([{ code: "23286600", priority: 1 }]),
false
);
assert.equal(window.grab.config.getCourses()[0].code, "23286599");
await advanceTime(5500);
assert.equal(
window.grab.config.setCourses([{ code: "23286600", priority: 1 }]),
true
);
assert.equal(window.grab.config.getCourses()[0].code, "23286600");
assert.match(mustGet(document, "cg-course-list").textContent, /23286600/);
assert.equal(
window.grab.config.setCourses([{ code: "   ", priority: 1, replaceCode: "23306047" }]),
false,
);
assert.equal(window.grab.config.setCourses([null]), false);
assert.equal(
window.grab.config.setCourses([
{ code: "23286514", priority: 1, teacherFilter: ["王教授"] },
{ code: " 23286514 ", priority: 2, replaceCode: "23306047" },
]),
false,
);
assert.equal(window.grab.config.getCourses().length, 1);
assert.equal(window.grab.config.getCourses()[0].code, "23286600");
assert.equal(window.grab.addCourse("   ", 1), false);
assert.equal(window.grab.addCourse(" 23286600 ", 2), false);
assert.equal(dropBtn.clickCount, 0);
assert.equal(selectBtn.clickCount, 0);
assert.equal(window.grab.config.setCourses(["23286777"]), true);
assert.equal(window.editCourseUI(0), true);
mustGet(document, "cg-edit-priority-0").value = "2";
assert.equal(window.saveCourseEditUI(0), true);
assert.equal(window.grab.config.getCourses()[0].priority, 2);
Object.preventExtensions(window.grab.config.getCourses());
assert.equal(
window.grab.config.setCourses([{ code: "23286888", priority: 1 }]),
false,
);
assert.equal(window.grab.config.getCourses().length, 1);
assert.equal(window.grab.config.getCourses()[0].code, "23286777");
});

test("拦截空白 replaceCode 与字符串过滤器、自定义 start 继承筛选并还原持久队列、原地与顶部字符串归一化", async () => {
const { window, document, advanceTime, getNowMs, reloadScript, mountTeachingClassRow, mountSelectedCourseRow } =
createInteractiveHarness();
const { selectBtn: s14 } = mountTeachingClassRow({ courseCode: "23286514", teacher: "【李四】教授" });
const { selectBtn: s99 } = mountTeachingClassRow({ courseCode: "23286599", teacher: "【赵六】教授" });
const { selectBtn: s88 } = mountTeachingClassRow({ courseCode: "23286888", teacher: "【钱七】教授" });
const { dropBtn } = mountSelectedCourseRow({ courseCode: "23306047" });

assert.equal(window.grab.config.setCourses([{ code: "23286514", priority: 1, replaceCode: "   " }]), false);
assert.equal(window.grab.config.setCourses([{ code: "23286514", priority: 1, teacherFilter: "王教授" }]), false);
assert.equal(window.grab.config.setCourses([{ code: "23286514", priority: 1, timeFilter: ["  "] }]), false);
assert.equal(window.grab.start([{ code: "   ", replaceCode: "23306047" }]), false);
assert.equal(window.grab.start([{ code: "23286514", priority: 1, replaceCode: "   " }]), false);
assert.equal(window.grab.start(["23286514", " 23286514 "]), false);
assert.equal(window.grab.start([{ code: "23286514", teacherFilter: "王教授" }]), false);
assert.equal(window.grab.status().status.isRunning, false);
assert.equal(dropBtn.clickCount, 0);

window.grab.config.setCourses([
{ code: "23286514", priority: 1, teacherFilter: ["王教授"] },
{ code: "23286599", priority: 2 },
]);
window.grab.start(["23286514"]);
assert.equal(window.grab.status().status.isRunning, true);
assert.deepEqual(Array.from(window.grab.status().status.activeCourses), ["23286514"]);
await advanceTime(1200);
assert.equal(s14.clickCount, 0);
assert.equal(s99.clickCount, 0);
window.grab.stop();
assert.equal(window.grab.config.getCourses().length, 2);
assert.deepEqual(Array.from(window.grab.config.getCourses()[0].teacherFilter), ["王教授"]);
assert.equal(window.grab.config.getCourses()[1].code, "23286599");

window.grab.start([{ code: "23286888", priority: 1, teacherFilter: ["王教授"] }]);
assert.equal(window.grab.status().status.isRunning, true);
await advanceTime(1200);
assert.equal(s88.clickCount, 0);
window.grab.stop();
assert.deepEqual(
Array.from(window.grab.config.getCourses().map((c) => c.code)),
["23286514", "23286599"],
);

const listRef = window.grab.config.getCourses();
listRef.push({ code: "23286701", teacherFilter: "非法字符串" });
assert.equal(window.grab.schedule(formatLocalDateTime(getNowMs() + 5000)), false);
assert.equal(window.grab.start(), false);
assert.equal(window.grab.start(["23286701"]), false);
assert.equal(window.grab.start([{ code: "23286701", priority: 2 }]), false);
assert.equal(window.grab.status().status.isRunning, false);
listRef.pop();
listRef.push({ code: "23286702", replaceCode: "   " });
assert.equal(window.grab.schedule(formatLocalDateTime(getNowMs() + 5000)), false);
assert.equal(window.grab.start(), false);
assert.equal(window.grab.start(["23286702"]), false);
assert.equal(window.grab.start([{ code: "23286702", priority: 2 }]), false);
assert.equal(dropBtn.clickCount, 0);
listRef.pop();

const protoFiltered = Object.assign(Object.create({ teacherFilter: ["王教授"] }), {
code: "23286514",
priority: 1,
replaceCode: "23306047",
});
window.grab.config.setCourses([
protoFiltered,
{ code: "23286599", priority: 2, replaceCode: "23306047" },
]);
window.grab.start([{ code: "23286514", priority: 2 }]);
assert.equal(window.grab.status().status.isRunning, true);
await advanceTime(1200);
assert.equal(s14.clickCount, 0);
assert.equal(dropBtn.clickCount, 0);
window.grab.stop();
assert.equal(window.grab.config.getCourses()[0].priority, 1);

window.grab.start([{ code: "23286599", replaceCode: "" }]);
assert.equal(window.grab.status().status.isRunning, true);
assert.equal(s99.clickCount, 1);
assert.equal(dropBtn.clickCount, 0);
window.grab.stop();
assert.equal(window.grab.config.getCourses()[1].replaceCode, "23306047");
await advanceTime(5500);

window.grab.start([{ code: "23286599", replaceCode: null }]);
assert.equal(window.grab.status().status.isRunning, true);
assert.equal(s99.clickCount, 2);
assert.equal(dropBtn.clickCount, 0);
window.grab.stop();
assert.equal(window.grab.config.getCourses()[1].replaceCode, "23306047");
await advanceTime(5500);

listRef.push(" 23286703 ");
assert.equal(window.grab.schedule(formatLocalDateTime(getNowMs() + 5000)), true);
assert.equal(window.grab.config.getCourses(), listRef);
assert.deepEqual(
{ code: listRef[2].code, priority: listRef[2].priority },
{ code: "23286703", priority: 999 },
);
window.grab.cancelSchedule();

reloadScript(source.replace("const TARGET_COURSES = [", 'const TARGET_COURSES = [" 23286514 ",'));
const topCourses = window.grab.config.getCourses();
assert.equal(topCourses[0].code, "23286514");
assert.equal(topCourses[0].priority, 999);
assert.match(mustGet(document, "cg-course-list").textContent, /23286514/);
assert.match(mustGet(document, "cg-course-list").textContent, /P999/);
assert.equal(window.editCourseUI(0), true);
window.cancelCourseEditUI();
});

test("运行期激活持久项校验与终态禁重加、未选中空值/空洞拦截、无优先级临时对象排序无 NaN", async () => {
const { window, document, advanceTime, mountTeachingClassRow, mountSelectedCourseRow } =
createInteractiveHarness();
const clickOrder = [];
const r101 = mountTeachingClassRow({ courseCode: "23286101" });
const r102 = mountTeachingClassRow({ courseCode: "23286102" });
const r103 = mountTeachingClassRow({ courseCode: "23286103" });
r101.selectBtn.onclick = () => clickOrder.push("23286101");
r102.selectBtn.onclick = () => clickOrder.push("23286102");
r103.selectBtn.onclick = () => clickOrder.push("23286103");
mountTeachingClassRow({ courseCode: "23286514", teacher: "【李四】教授" });
const { dropBtn } = mountSelectedCourseRow({ courseCode: "23306047" });

window.grab.config.setCourses([
{ code: "23286101", priority: 3 },
{ code: "23286103", priority: 1 },
]);
const q = window.grab.config.getCourses();
q.push(null);
assert.equal(window.grab.start(["23286103"]), false);
assert.equal(window.grab.status().status.isRunning, false);
q.pop();
q.length = 3;
assert.equal(window.grab.start(["23286103"]), false);
assert.equal(window.grab.status().status.isRunning, false);
q.length = 2;

window.grab.start(["23286101", { code: "23286102" }, "23286103"]);
assert.equal(window.grab.status().status.isRunning, true);
assert.deepEqual(clickOrder, ["23286103", "23286101", "23286102"]);
window.grab.stop();
await advanceTime(5500);

clickOrder.length = 0;
const noPrioPersistent = { code: "23286102" };
window.grab.config.setCourses([
{ code: "23286101", priority: 3 },
noPrioPersistent,
{ code: "23286103", priority: 1 },
]);
window.grab.start();
assert.equal(window.grab.status().status.isRunning, true);
assert.deepEqual(clickOrder, ["23286103", "23286101", "23286102"]);
window.grab.stop();
assert.equal(window.grab.config.getCourses()[1], noPrioPersistent);
assert.equal("priority" in window.grab.config.getCourses()[1], false);
await advanceTime(5500);

clickOrder.length = 0;
window.grab.config.setCourses([]);
window.grab.config.getCourses().push({ code: "23286101", priority: 1, replaceCode: [] });
window.grab.start([{ code: "23286101", replaceCode: "" }]);
assert.equal(window.grab.status().status.isRunning, true);
assert.deepEqual(clickOrder, ["23286101"]);
assert.equal(dropBtn.clickCount, 0);
window.grab.stop();
await advanceTime(5500);

const kcPanel = document.createElement("div");
kcPanel.className = "panel panel-info";
const kcHead = document.createElement("div");
kcHead.className = "panel-heading kc_head";
kcHead.innerHTML = '<h3 class="panel-title"><span class="kcmc">(23286990)<a>动态展开课</a></span></h3><input type="hidden" name="kch_id" value="23286990">';
kcPanel.appendChild(kcHead);
document.body.appendChild(kcPanel);

window.grab.config.setCourses([
{ code: "23286514", priority: 1, teacherFilter: ["王教授"] },
{ code: "23286103", priority: 2 },
{ code: "23286990", priority: 3, teacherFilter: ["张教授"] },
]);
const liveQ = window.grab.config.getCourses();
liveQ.push({ code: "23286702", replaceCode: "   " });
liveQ.push({ code: "23286701", teacherFilter: "非法字符串" });
liveQ.push(Object.freeze({ code: " 23286705 ", priority: 1 }));

const hostConfirmBtn = document.createElement("button");
hostConfirmBtn.textContent = "确定";
document.body.appendChild(hostConfirmBtn);

window.grab.start(["23286103"]);
assert.equal(window.grab.status().status.isRunning, true);
assert.equal(window.grab.removeCourse("23286103"), false);
assert.equal(window.grab.addCourse("23286990"), true);
await advanceTime(1600);
assert.equal(kcHead.clickCount > 0, true);
assert.equal(window.grab.removeCourse("23286990"), false);
window.grab.stop();
await advanceTime(5500);

window.grab.start(["23286514", "23286103"]);
assert.equal(window.grab.status().status.isRunning, true);
assert.equal(window.grab.removeCourse("23286103"), false);
assert.equal(window.grab.addCourse("23286702"), false);
assert.equal(window.grab.addCourse("23286701"), false);
assert.equal(window.grab.addCourse("23286705"), false);
assert.equal(dropBtn.clickCount, 0);

const tdAct103 = r103.row.querySelector("td.an");
tdAct103.innerHTML = '<button onclick="quitCourse()">退选</button>';
await advanceTime(5000);
assert.deepEqual(Array.from(window.grab.status().status.selectedCourses), ["23286103"]);
assert.equal(window.grab.addCourse("23286103"), false);
const idx103 = window.grab.config.getCourses().findIndex((c) => c && c.code === "23286103");
if (idx103 !== -1) window.grab.config.getCourses().splice(idx103, 1);
assert.equal(window.grab.addCourse("23286103"), false);
assert.equal(window.grab.status().status.activeCourses.includes("23286103"), false);

const tdAct14 = document.body.children
.filter((el) => el.tagName === "TABLE")
.find((t) => t.textContent.includes("23286514"))
.querySelector("td.an");
const orig14 = r101.row.parentElement;
assert.ok(orig14 && tdAct14);
const tdTeacher14 = tdAct14.parentElement.querySelector("td.jsxmzc");
tdTeacher14.textContent = "【王教授】";
await advanceTime(2500);
tdAct14.innerHTML = '<button onclick="quitCourse()">退选</button>';
await advanceTime(5500);
assert.equal(window.grab.status().status.isRunning, false);
});
