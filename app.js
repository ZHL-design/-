/* 智能课表 · 网页版
   核心：连堂大节 + 周次区间/单双周 + 同格多课；数据存 localStorage，离线可用。
   AI 为可选增强层，失败自动降级为本地规则。 */
(function () {
  'use strict';

  // ============ 常量 ============
  const STORAGE_KEY = 'smart_timetable_v1';
  const DATA_VERSION = 3;
  // 默认学期：第 1 周周一。2026 秋季学期 16 周，12 月初正好第 14 周。
  const DEFAULT_SEMESTER = '2026-08-31';
  const WEEK_NAMES = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const WEEK_CN = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 7, '天': 7 };

  const REAL_PERIODS = [
    ['08:15', '09:00'], ['09:05', '09:50'], ['10:05', '10:50'], ['10:55', '11:40'],
    ['14:00', '14:45'], ['14:50', '15:35'], ['15:50', '16:35'], ['16:40', '17:25'],
    ['18:30', '19:15'], ['19:20', '20:05'], ['20:15', '21:00']
  ];
  const SLOTS = [[1, 2], [3, 4], [5, 6], [7, 8], [9, 9], [10, 10], [11, 11]];

  // 默认服务：地址和密钥都内置，界面上不再让用户看到，也不用填。
  // 想换服务商就在设置里切到「自定义」，可以存多套。
  const BUILTIN_AI = {
    name: '默认服务',
    base: 'https://sta1n.ai/v1',
    key: 'sk-r3cg9TcVTqKGyyOW4VfCtlYEWjxJnR9NM2lebVS0Db7XMCN9',
    model: 'gemini-3.1-flash-lite'
  };

  // 示例：按真实班级课表结构录入（1-16 周主表）
  const REAL_SAMPLE = [
    ['数字图像处理及应用', '', '罗文骏', 1, 1, 2, '二教110', '理论', 1, 16, 'all', ''],
    ['数据库原理及应用', '', '廖嘉辉', 1, 3, 4, '西教A301', '理论', 1, 16, 'all', ''],
    ['体育III', '', '刘传平', 1, 5, 6, '体育场（蓝区）', '体育', 1, 16, 'all', ''],
    ['机器学习', '', '黄海涛', 1, 7, 8, '二教306', '理论', 1, 16, 'all', ''],
    ['大学英语III', '', '杨明', 2, 1, 2, '二教113', '理论', 1, 16, 'all', ''],
    ['操作系统', '', '夏钰红', 2, 3, 4, '二教311', '理论', 1, 16, 'all', ''],
    ['PBL项目实践3/7', '', '郑鑫', 2, 7, 8, '二教505', '实践', 1, 15, 'odd', ''],
    ['机器学习', '', '黄海涛', 2, 9, 9, '二教306', '理论', 1, 16, 'all', ''],
    ['概率统计', '', '孙娜', 3, 1, 2, '西教A303', '理论', 1, 16, 'all', ''],
    ['操作系统', '', '夏钰红', 3, 1, 2, '二教408', '理论', 2, 16, 'even', ''],
    ['数字图像处理及应用', '', '罗文骏', 3, 1, 2, '西教B306', '理论', 1, 15, 'odd', ''],
    ['操作系统', '', '夏钰红', 3, 3, 4, '二教408', '理论', 2, 16, 'even', ''],
    ['数字图像处理及应用', '', '罗文骏', 3, 3, 4, '西教B306', '理论', 1, 15, 'odd', ''],
    ['PBL项目实践3/7', '', '郑鑫', 3, 5, 6, '二教106', '实践', 1, 16, 'all', ''],
    ['马克思主义基本原理', '', '尹可佳', 3, 7, 8, '西教B401', '理论', 1, 16, 'all', ''],
    ['数据库原理及应用', '', '廖嘉辉', 3, 9, 9, '二教109', '理论', 2, 16, 'even', ''],
    ['社会主义发展史', '', '李晓蓝', 4, 1, 2, '西教B201', '理论', 1, 15, 'odd', ''],
    ['概率统计', '', '孙娜', 4, 1, 2, '西教A303', '理论', 2, 16, 'even', ''],
    ['马克思主义基本原理', '', '尹可佳', 4, 1, 2, '二教205', '理论', 9, 15, 'odd', ''],
    ['劳动Ⅱ', '', '罗在明', 4, 5, 6, '启航广场', '实践', 10, 10, 'all', '仅第 10 周'],
    ['大学生创新创业基础', '', '黄红娇', 4, 7, 8, '东教A201', '理论', 7, 13, 'odd', ''],
    ['大学英语III', '', '杨刚', 5, 1, 2, '二教110', '理论', 1, 16, 'all', ''],
    ['大学英语III', '', '杨明', 5, 3, 4, '二教113', '理论', 1, 16, 'all', ''],
    ['形势与政策（三）', '', '冯国元', 5, 5, 6, '西教B301', '理论', 6, 8, 'even', '']
  ];
  const LEGACY_NAMES = new Set(['高等数学', '大学英语', 'Python 程序设计', '线性代数', '体育', '数据结构', '马克思主义基本原理']);

  // ============ 工具 ============
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad2 = (n) => String(n).padStart(2, '0');
  const uid = () => Math.random().toString(36).slice(2, 10);

  function parseDate(s) {
    const p = String(s || '').split('-').map(Number);
    return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
  }
  function fmtDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function cnDate(d) { return (d.getMonth() + 1) + '月' + d.getDate() + '日'; }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function isoWeekday(d) { return ((d.getDay() + 6) % 7) + 1; }
  function mondayOf(d) { return addDays(d, -(isoWeekday(d) - 1)); }
  function dayDiff(a, b) {
    return Math.round((Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) -
      Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) / 86400000);
  }
  function today() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function minutesOf(hhmm) { const p = String(hhmm).split(':').map(Number); return (p[0] || 0) * 60 + (p[1] || 0); }

  function asPeriods(v) {
    let nums = [];
    if (Array.isArray(v)) {
      v.forEach(x => {
        if (typeof x === 'string' && x.includes('-')) {
          const [a, b] = x.split('-').map(Number); for (let i = a; i <= b; i++) nums.push(i);
        } else nums.push(Number(x));
      });
    } else {
      String(v || '').split(/[,，、\s]+/).forEach(part => {
        if (!part) return;
        if (/^\d+-\d+$/.test(part)) {
          const [a, b] = part.split('-').map(Number); for (let i = a; i <= b; i++) nums.push(i);
        } else { const m = part.match(/\d+/); if (m) nums.push(Number(m[0])); }
      });
    }
    return [...new Set(nums.filter(n => n >= 1 && n <= 11))].sort((a, b) => a - b);
  }
  function colorIndex(name) {
    let h = 0; for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return h % 6;
  }
  function slotLabel(c) {
    return c.periodStart === c.periodEnd ? '第' + c.periodStart + '节' : '第' + c.periodStart + '-' + c.periodEnd + '节';
  }
  function weekLabel(c) {
    const suf = c.parity === 'odd' ? '单' : (c.parity === 'even' ? '双' : '');
    return (c.startWeek === c.endWeek ? String(c.startWeek) : c.startWeek + '-' + c.endWeek) + suf;
  }
  function placeOf(c) { return c.location || '地点未填'; }

  // ============ 数据层 ============
  function defaultPeriods() { return REAL_PERIODS.map(x => x.slice()); }
  function defaultData() {
    return {
      version: DATA_VERSION,
      meta: {},
      settings: {
        semesterStart: DEFAULT_SEMESTER, leadMinutes: 15, maxWeeks: 16,
        periodTimes: defaultPeriods(),
        useBuiltin: true, builtinModel: '', builtinKey: '',
        customs: [], activeCustom: '',
        model: '', visionModel: '', aiContext: 20, modelPool: []
      },
      courses: [], exceptions: []
    };
  }
  function makeCourse(row) {
    const [name, code, teacher, weekday, ps, pe, location, category, sw, ew, parity, note] = row;
    return {
      id: uid(), name, code: code || '', teacher, weekday,
      periodStart: ps, periodEnd: pe, location,
      campus: '', category: category || '理论',
      startWeek: sw, endWeek: ew, parity, note,
      progress: '', materials: '', homework: ''
    };
  }
  function normalizeCourse(c) {
    const arr = asPeriods(c.periods || (c.periodStart ? [c.periodStart] : [1]));
    const ps = Number(c.periodStart) || arr[0] || 1;
    const pe = Number(c.periodEnd) || arr[arr.length - 1] || ps;
    return {
      id: c.id || uid(), name: c.name || '', code: c.code || '', teacher: c.teacher || '',
      weekday: Number(c.weekday) || 1, periodStart: ps, periodEnd: Math.max(ps, pe),
      location: c.location || '', campus: c.campus || '', category: c.category || '理论',
      startWeek: Number(c.startWeek) || 1, endWeek: Number(c.endWeek) || 16,
      parity: ['all', 'odd', 'even'].includes(c.parity) ? c.parity : 'all',
      note: c.note || '', progress: c.progress || '', materials: c.materials || '', homework: c.homework || ''
    };
  }

  let memoryFallback = null;
  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        const base = defaultData();
        const settings = Object.assign(base.settings, d.settings || {});
        if (Array.isArray(settings.periodTimes)) {
          const arr = settings.periodTimes.slice();
          while (arr.length < 11) arr.push(REAL_PERIODS[arr.length] || ['00:00', '00:00']);
          settings.periodTimes = arr.slice(0, 11).map(x => x.slice());
        } else if (settings.periodTimes && typeof settings.periodTimes === 'object') {
          const arr = settings.periodTimes['成都校区'] || REAL_PERIODS;
          settings.periodTimes = arr.slice(0, 11).map(x => x.slice());
        }
        // 默认 / 自定义：老版本只有一个手动接口，搬成第一套自定义配置
        // （但默认还是走新的内置服务，老配置留在「自定义」里，随时能切回去）
        if (!(d.settings && Array.isArray(d.settings.customs))) {
          settings.customs = [];
          const ob = String(settings.apiBase || '').trim(), ok = String(settings.apiKey || '').trim();
          if (ob || ok) {
            settings.customs.push({ id: uid(), name: '旧接口', base: ob, key: ok, model: String(settings.model || '').trim() });
          }
        }
        settings.customs = settings.customs.filter(c => c && typeof c === 'object').map(c => ({
          id: c.id || uid(), name: String(c.name || '未命名接口'),
          base: String(c.base || ''), key: String(c.key || ''), model: String(c.model || '')
        }));
        if (!settings.activeCustom || !settings.customs.some(c => c.id === settings.activeCustom)) {
          settings.activeCustom = settings.customs[0] ? settings.customs[0].id : '';
        }
        if (settings.useBuiltin === false && !settings.customs.length) {
          settings.customs.push({ id: uid(), name: '我的接口', base: '', key: '', model: '' });
          settings.activeCustom = settings.customs[0].id;
        }
        if (settings.useBuiltin === undefined) settings.useBuiltin = true;
        if (settings.aiContext === undefined) settings.aiContext = 20;

        // v2 及更早：学期起点被自动设成了「打开那天所在周的周一」，
        // 结果永远显示第 1 周。这里对新版默认值纠正一次。
        const ver = Number(d.version) || 1;
        if (ver < DATA_VERSION) {
          settings.semesterStart = DEFAULT_SEMESTER;
          settings.maxWeeks = 16;
          if (settings.useBuiltin !== false) {
            // 老的内置模型名（deepseek-chat 之类）在现在的默认服务上没有，清掉走默认
            settings.builtinModel = '';
            settings.model = '';
          }
        }

        let courses;
        const legacy = ver < 2 && Array.isArray(d.courses) && d.courses.length &&
          d.courses.every(c => LEGACY_NAMES.has(c.name));
        if (legacy) courses = REAL_SAMPLE.map(makeCourse);
        else courses = (Array.isArray(d.courses) ? d.courses : []).map(normalizeCourse);
        const out = { version: DATA_VERSION, meta: d.meta || {}, settings, courses, exceptions: Array.isArray(d.exceptions) ? d.exceptions : [] };
        // 升级过就立刻落盘，下次打开不用再迁一遍
        if (ver < DATA_VERSION) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(out)); } catch (e) { } }
        return out;
      }
    } catch (e) { console.warn('读取本地数据失败', e); }
    if (memoryFallback) return memoryFallback;
    const d = defaultData();
    d.courses = REAL_SAMPLE.map(makeCourse);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(d)); } catch (e) { /* 内存兜底 */ }
    return d;
  }
  function saveData() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
    catch (e) { memoryFallback = data; toast('本地存储不可用，本次数据只保留在内存中'); }
    flashSaved();
  }
  let saveChipTimer = null;
  function flashSaved() {
    const el = $('saveChip'); if (!el) return;
    el.classList.add('flash');
    clearTimeout(saveChipTimer);
    saveChipTimer = setTimeout(() => el.classList.remove('flash'), 1000);
  }
  let data = loadData();

  // ============ 查询引擎 ============
  function weekInfo(day) {
    const week = Math.floor(dayDiff(day, parseDate(data.settings.semesterStart)) / 7) + 1;
    return { week, parity: (week % 2 === 0) ? 'even' : 'odd' };
  }
  function getTimes() {
    const pt = data.settings.periodTimes;
    return Array.isArray(pt) ? pt : REAL_PERIODS;
  }
  function periodBounds(p) {
    const t = getTimes();
    return (p >= 1 && p <= t.length) ? t[p - 1] : ['00:00', '00:00'];
  }
  function hit(c, week, parity) {
    if (week < (c.startWeek || 1) || week > (c.endWeek || 16)) return false;
    if (c.parity === 'odd' && parity !== 'odd') return false;
    if (c.parity === 'even' && parity !== 'even') return false;
    return true;
  }
  function effectiveWeekday(day) {
    const ds = fmtDate(day);
    // 只有「整天停课」才让当天没课；单节课停上由 stoppedOn 单独判断
    const exc = data.exceptions.find(e => e.date === ds && e.kind === '停课' && !e.courseId);
    if (exc) return { wd: isoWeekday(day), closed: true, exc };
    const mk = data.exceptions.find(e => e.date === ds && e.kind === '补课');
    let wd = isoWeekday(day);
    if (mk && mk.targetWeekday) wd = Number(mk.targetWeekday);
    return { wd, closed: false, exc: mk || null };
  }
  function stoppedOn(courseId, ds) {
    return data.exceptions.some(e => e.date === ds && e.kind === '停课' && e.courseId === courseId);
  }
  function coursesOn(day) {
    const { week, parity } = weekInfo(day);
    const eff = effectiveWeekday(day);
    if (eff.closed) return [];
    const ds = fmtDate(day);
    const out = [];
    data.courses.forEach(c => {
      if (Number(c.weekday) !== eff.wd || !hit(c, week, parity) || stoppedOn(c.id, ds)) return;
      const b0 = periodBounds(c.periodStart), b1 = periodBounds(c.periodEnd);
      out.push({ course: c, periodStart: c.periodStart, periodEnd: c.periodEnd,
        start: b0[0], end: b1[1], week, date: ds });
    });
    return out.sort((a, b) => a.periodStart - b.periodStart || minutesOf(a.start) - minutesOf(b.start));
  }
  function candidates(day, s, e) {
    const { week, parity } = weekInfo(day);
    const eff = effectiveWeekday(day);
    if (eff.closed) return [];
    const ds = fmtDate(day);
    return data.courses
      .filter(c => Number(c.weekday) === eff.wd && c.periodStart <= e && c.periodEnd >= s)
      .map(c => ({ course: c, active: hit(c, week, parity), stopped: stoppedOn(c.id, ds) }))
      .sort((a, b) => (b.active - a.active) || a.course.periodStart - b.course.periodStart);
  }
  function nextCourse(now) {
    for (let off = 0; off < 15; off++) {
      const d = addDays(today(), off);
      for (const e of coursesOn(d)) {
        if (off === 0 && minutesOf(e.start) <= now.getHours() * 60 + now.getMinutes()) continue;
        return Object.assign({ startDt: new Date(d.getFullYear(), d.getMonth(), d.getDate(),
          Math.floor(minutesOf(e.start) / 60), minutesOf(e.start) % 60) }, e);
      }
    }
    return null;
  }
  function extraText(c) {
    const p = [];
    if (c.progress) p.push('进度：' + c.progress);
    if (c.materials) p.push('带：' + c.materials);
    if (c.homework) p.push('作业：' + c.homework);
    if (c.note) p.push(c.note);
    return p.join('；');
  }
  function stateOf(e, now) {
    const nowM = now.getHours() * 60 + now.getMinutes();
    const st = minutesOf(e.start), ed = minutesOf(e.end);
    if (nowM > ed) return { text: '已结束', cls: 'done', past: true };
    if (nowM >= st) return { text: '进行中', cls: 'now', past: false };
    if (st - nowM <= 60) return { text: '即将开始', cls: 'soon', past: false };
    return { text: '待上课', cls: '', past: false };
  }

  // ============ 通用 UI ============
  let toastTimer = null;
  function toast(msg) {
    const el = $('toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }
  function openModal(opt) {
    $('modalTitle').textContent = opt.title || '提示';
    $('modalBody').innerHTML = opt.body || '';
    const box = document.querySelector('.modal-box');
    if (box) box.classList.toggle('wide', !!opt.wide);
    const foot = $('modalFoot'); foot.innerHTML = '';
    (opt.buttons || [{ label: '关闭' }]).forEach(b => {
      const btn = document.createElement('button');
      btn.className = 'btn ' + (b.primary ? 'btn-primary' : '');
      btn.textContent = b.label;
      btn.onclick = () => { if (b.onClick) b.onClick(); else closeModal(); };
      foot.appendChild(btn);
    });
    $('modal').classList.remove('hidden');
  }
  function closeModal() { $('modal').classList.add('hidden'); }
  $('modalClose').onclick = closeModal;
  $('modalMask').onclick = closeModal;

  const ICON_CAL = '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>';
  const ICON_CAL_X = '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M10 14l4 4M14 14l-4 4"/></svg>';
  const ICON_BOOK = '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 4h7a3 3 0 013 3v13a3 3 0 00-3-3H4zM20 4h-3a3 3 0 00-3 3v13a3 3 0 013-3h3z"/></svg>';

  function emptyState(icon, title, desc, buttons) {
    return '<div class="empty"><div class="empty-ico">' + icon + '</div>' +
      '<b>' + esc(title) + '</b><p>' + esc(desc) + '</p>' +
      '<div class="row">' + (buttons || '') + '</div></div>';
  }

  // ============ 页面状态 ============
  let viewDate = today();
  let viewMode = 'week';
  let settingsFilled = false;   // 设置表单是否已按当前数据填过一次
  let aiHistory = [];           // 最近几轮对话，让 AI 记得上文
  let aiFocusId = null;         // 当前在聊的课程
  let aiCards = {};             // 对话里的待确认卡片
  let aiCardSeq = 0;
  let aiLastWrites = [];        // 刚写进去的内容，方便追问「记哪了」
  let aiCtl = null;             // 正在进行的请求，点「停止」就掐断它
  let editingId = null;

  // ============ 渲染：顶部 ============
  function renderTop() {
    const d = today();
    $('todayLabel').textContent = cnDate(d) + ' ' + WEEK_NAMES[isoWeekday(d)];
  }

  // ============ 渲染：下一节课 ============
  function renderNextBar() {
    const n = nextCourse(new Date());
    const el = $('nextBarText');
    if (!n) {
      el.innerHTML = '近两周没有排课';
      return;
    }
    const diff = Math.round((n.startDt - new Date()) / 60000);
    const when = diff <= 0 ? '正在上课'
      : diff < 60 ? '还有 ' + diff + ' 分钟'
        : diff < 1440 ? '还有 ' + Math.floor(diff / 60) + ' 小时'
          : '还有 ' + Math.floor(diff / 1440) + ' 天';
    const isToday = fmtDate(n.startDt) === fmtDate(today());
    const dayTxt = isToday ? '今天' : cnDate(n.startDt) + ' ' + WEEK_NAMES[isoWeekday(n.startDt)];
    el.innerHTML = '下一节 <b>' + esc(n.course.name) + '</b> · ' + dayTxt + ' ' +
      esc(slotLabel(n.course)) + ' ' + esc(n.start) + '·' + esc(placeOf(n.course)) +
      ' · <span class="amber">' + when + '</span>';
  }

  // ============ 渲染：本周网格 ============
  function renderWeek() {
    const mon = mondayOf(viewDate);
    let g = '<div class="week-grid"><div class="wg-head">节次</div>';
    for (let i = 1; i <= 7; i++) {
      const cd = addDays(mon, i - 1);
      const isT = fmtDate(cd) === fmtDate(today());
      g += '<div class="wg-head' + (isT ? ' col-today' : '') + '">' + WEEK_NAMES[i] +
        '<span>' + (cd.getMonth() + 1) + '/' + cd.getDate() + '</span></div>';
    }
    for (const [s, e] of SLOTS) {
      const b0 = periodBounds(s), b1 = periodBounds(e);
      g += '<div class="wg-slot">' + (s === e ? '第' + s + '节' : '第' + s + '-' + e + '节') +
        '<span>' + b0[0] + '–' + b1[1] + '</span></div>';
      for (let wd = 1; wd <= 7; wd++) {
        const day = addDays(mon, wd - 1);
        const isT = fmtDate(day) === fmtDate(today());
        const ds = fmtDate(day);
        const eff = effectiveWeekday(day);
        let inner = '', addable = !eff.closed, blank = true;
        if (eff.closed) inner = '<div class="rest">停课</div>';
        else {
          const list = candidates(day, s, e);
          blank = !list.length;
          if (list.length) {
            const show = list.slice(0, 3);
            inner = show.map(x => {
              const c = x.course;
              return '<div class="course-chip c' + colorIndex(c.name) + (x.active ? '' : ' dim') +
                (x.stopped ? ' stopped' : '') + '" data-chip="' + esc(c.id) + '|' + ds + '">' +
                '<div class="cc-name">' + esc(c.name) + '</div>' +
                '<div class="cc-meta">' + esc(c.location || '') + '</div>' +
                '<span class="cc-week">' + (x.stopped ? '停上' : esc(weekLabel(c))) + '</span></div>';
            }).join('') + (list.length > 3 ? '<div class="rest">+' + (list.length - 3) + '</div>' : '');
          }
        }
        g += '<div class="wg-cell' + (isT ? ' col-today' : '') + (addable ? ' addable' : '') + '"' +
          (addable && blank ? ' data-cell="' + ds + '|' + s + '|' + e + '"' : '') + '>' +
          inner + (addable ? '<button class="cell-add" data-add="' + ds + '|' + s + '|' + e + '" title="加课">+</button>' : '') +
          '</div>';
      }
    }
    g += '</div>';
    return g;
  }

  // ============ 渲染：今日列表 ============
  function renderDay() {
    const list = coursesOn(viewDate);
    const now = new Date();
    const isToday = fmtDate(viewDate) === fmtDate(today());
    const head = '<div class="day-head"><b>' + cnDate(viewDate) + ' ' + WEEK_NAMES[isoWeekday(viewDate)] + '</b>' +
      '<span>' + (list.length ? list.length + ' 节课' : '没有课') + '</span></div>';
    if (!list.length) {
      const none = data.courses.length === 0;
      return head + emptyState(ICON_CAL,
        none ? '还没有课程' : '这一天没有课',
        none ? '先载入一份示例课表，看看真实课表长什么样' : '切到本周看看整周的安排',
        none
          ? '<button class="btn btn-primary" data-action="sample">载入示例课表</button><button class="btn" data-action="addcourse">手动录入</button>'
          : '<button class="btn btn-primary" data-action="week">看本周课表</button>');
    }
    return head + '<div class="daylist">' + list.map(e => {
      const c = e.course, st = stateOf(e, now);
      const past = isToday && st.past ? ' past' : '';
      return '<div class="lesson c' + colorIndex(c.name) + past + '" data-chip="' + esc(c.id) + '|' + e.date + '">' +
        '<div class="lesson-time"><b>' + esc(e.start) + '</b><span>' + esc(e.end) + '</span></div>' +
        '<div class="lesson-main"><div class="lesson-name">' + esc(c.name) + '</div>' +
        '<div class="lesson-meta">' + esc(slotLabel(c)) + ' · ' + esc(placeOf(c)) +
        (c.teacher ? ' · ' + esc(c.teacher) : '') +
        ' <em>· ' + esc(weekLabel(c)) + '周</em></div></div>' +
        '<span class="lesson-state ' + st.cls + '">' + st.text + '</span></div>';
    }).join('') + '</div>';
  }

  function renderView() {
    const isWeek = viewMode === 'week';
    if (isWeek) {
      const mon = mondayOf(viewDate);
      $('dateLabel').textContent = cnDate(mon) + ' – ' + cnDate(addDays(mon, 6));
    } else {
      $('dateLabel').textContent = cnDate(viewDate) + ' ' + WEEK_NAMES[isoWeekday(viewDate)];
    }
    const focus = isWeek ? mondayOf(viewDate) : viewDate;
    const wi = weekInfo(focus);
    $('weekTitle').textContent = '第 ' + wi.week + ' 周';
    const tag = $('weekTag');
    tag.textContent = wi.parity === 'odd' ? '单周' : '双周';
    tag.classList.toggle('even', wi.parity === 'even');
    $('viewWrap').innerHTML = isWeek ? renderWeek() : renderDay();
    $('viewTip').textContent = isWeek
      ? '点空白格直接加课，点课程色块可以改时间、停上这一节或删除'
      : '点任意一节课可以修改、停上或删除';
    document.querySelectorAll('#segView button').forEach(b =>
      b.classList.toggle('on', b.dataset.view === (isWeek ? 'week' : 'day')));
    document.querySelectorAll('#segView button')[0].textContent = '本周';
  }

  // ============ 渲染：课程清单 ============
  let courseQuery = '';
  function renderCourses() {
    const all = data.courses;
    const q = courseQuery.trim().toLowerCase();
    const hitText = (c) => (c.name + ' ' + c.teacher + ' ' + c.location + ' ' + c.note + ' ' + c.materials).toLowerCase().includes(q);
    const list0 = q ? all.filter(hitText) : all;
    $('courseCount').textContent = q
      ? '找到 ' + list0.length + ' / ' + all.length + ' 门'
      : (all.length ? all.length + ' 门课' : '还没有课程');
    if (!all.length) {
      $('courseList').innerHTML = emptyState(ICON_BOOK, '还没有课程',
        '载入一份示例看效果，或者直接新增自己的课',
        '<button class="btn btn-primary" data-action="sample">载入示例课表</button><button class="btn" data-action="addcourse">新增课程</button>');
      return;
    }
    if (!list0.length) {
      $('courseList').innerHTML = emptyState(ICON_BOOK, '没找到「' + esc(q) + '」',
        '换个关键词试试，课程名、老师、教室都能搜',
        '<button class="btn" data-action="clearsearch">清空搜索</button>');
      return;
    }
    const list = list0.slice().sort((a, b) =>
      a.weekday - b.weekday || a.periodStart - b.periodStart || a.name.localeCompare(b.name, 'zh'));
    let html = '', lastWd = 0;
    list.forEach(c => {
      if (c.weekday !== lastWd) {
        lastWd = c.weekday;
        const n = list.filter(x => x.weekday === c.weekday).length;
        html += '<div class="day-divider">' + WEEK_NAMES[c.weekday] + '<span>' + n + ' 门</span></div>';
      }
      html += '<div class="course-row c' + colorIndex(c.name) + '" data-edit="' + esc(c.id) + '" title="点击修改">' +
        '<div class="cr-name">' + esc(c.name) + '<small>' + esc(c.teacher || '未填教师') +
        (c.note ? ' · ' + esc(c.note) : '') + '</small>' +
        (c.materials ? '<span class="cr-extra">要带 ' + esc(c.materials) + '</span>' : '') + '</div>' +
        '<div class="cr-cell">' + WEEK_NAMES[c.weekday] + ' ' + esc(slotLabel(c)) + '</div>' +
        '<div class="cr-cell place">' + esc(c.location || '未填地点') + '</div>' +
        '<div class="cr-week">' + esc(weekLabel(c)) + ' 周</div>' +
        '<div class="cr-actions"><button class="link-btn del" data-del="' + esc(c.id) + '">删除</button></div></div>';
    });
    $('courseList').innerHTML = html;
    $('courseList').querySelectorAll('[data-edit]').forEach(row => row.onclick = (ev) => {
      if (ev.target.closest('[data-del]')) return;
      openCourseForm(row.dataset.edit);
    });
    $('courseList').querySelectorAll('[data-del]').forEach(b => b.onclick = (ev) => {
      ev.stopPropagation();
      confirmDeleteCourse(b.dataset.del);
    });
  }
  function confirmDeleteCourse(id) {
    const c = data.courses.find(x => x.id === id);
    openModal({
      title: '删除课程',
      body: '确定删除「' + esc(c ? c.name : '') + '」吗？删除后不能恢复。',
      buttons: [{ label: '取消' }, {
        label: '删除', primary: true, onClick: () => {
          data.courses = data.courses.filter(x => x.id !== id);
          saveData(); closeModal(); refreshAll(); toast('已删除');
        }
      }]
    });
  }

  // ============ 课程表单 ============
  function openCourseForm(id, preset) {
    editingId = id || null;
    const c = id ? data.courses.find(x => x.id === id) : null;
    const pre = preset || {};
    const wdSel = c ? c.weekday : (pre.weekday || 1);
    const psSel = c ? c.periodStart : (pre.periodStart || 1);
    const peSel = c ? c.periodEnd : (pre.periodEnd || 2);
    const periodOpts = (sel) => Array.from({ length: 11 }, (_, i) =>
      '<option value="' + (i + 1) + '"' + (sel === i + 1 ? ' selected' : '') + '>第' + (i + 1) + '节</option>').join('');
    const weekOpts = (sel) => Array.from({ length: 30 }, (_, i) =>
      '<option value="' + (i + 1) + '"' + (sel === i + 1 ? ' selected' : '') + '>第' + (i + 1) + '周</option>').join('');
    const body = '<form id="courseForm" class="modal-form">' +
      '<label class="field span2"><span>课程名</span><input type="text" id="fName" required placeholder="如 数字图像处理及应用" value="' + esc(c ? c.name : '') + '"></label>' +
      '<label class="field"><span>教师</span><input type="text" id="fTeacher" placeholder="选填" value="' + esc(c ? c.teacher : '') + '"></label>' +
      '<label class="field"><span>星期</span><select id="fWeekday">' +
      WEEK_NAMES.slice(1).map((w, i) => '<option value="' + (i + 1) + '"' + (wdSel === i + 1 ? ' selected' : '') + '>' + w + '</option>').join('') +
      '</select></label>' +
      '<label class="field"><span>开始节</span><select id="fPeriodStart">' + periodOpts(psSel) + '</select></label>' +
      '<label class="field"><span>结束节<i class="hint" title="连堂就填不同的节次，如 1 和 2；单节填相同的数字">?</i></span><select id="fPeriodEnd">' + periodOpts(peSel) + '</select></label>' +
      '<label class="field span2"><span>地点</span><input type="text" id="fLocation" placeholder="如 二教110" value="' + esc(c ? c.location : '') + '"></label>' +
      '<label class="field"><span>起始周</span><select id="fStartWeek">' + weekOpts(c ? c.startWeek : 1) + '</select></label>' +
      '<label class="field"><span>结束周</span><select id="fEndWeek">' + weekOpts(c ? c.endWeek : 16) + '</select></label>' +
      '<label class="field span2"><span>单双周<i class="hint" title="每周 = 区间内每周都上；单周 = 1、3、5…；双周 = 2、4、6…">?</i></span>' +
      '<select id="fParity">' +
      [['all', '每周'], ['odd', '只有单周'], ['even', '只有双周']].map(x =>
        '<option value="' + x[0] + '"' + (c && c.parity === x[0] ? ' selected' : '') + '>' + x[1] + '</option>').join('') +
      '</select></label>' +
      '<label class="field span2"><span>备注</span><input type="text" id="fNote" placeholder="选填" value="' + esc(c ? c.note : '') + '"></label>' +
      '<div class="form-sep span2"><span>上课提醒</span><i>填了会在课表详情和提醒里显示</i></div>' +
      '<label class="field span2"><span>要带的东西</span><input type="text" id="fMaterials" placeholder="如 三本英语书" value="' + esc(c ? c.materials : '') + '"></label>' +
      '<label class="field"><span>当前进度</span><input type="text" id="fProgress" placeholder="如 第三章" value="' + esc(c ? c.progress : '') + '"></label>' +
      '<label class="field"><span>作业</span><input type="text" id="fHomework" placeholder="如 习题 3-5" value="' + esc(c ? c.homework : '') + '"></label>' +
      '</form>';
    openModal({
      title: c ? '修改课程' : '新增课程', body,
      buttons: [{ label: '取消' }, {
        label: c ? '保存' : '添加', primary: true, onClick: () => {
          const f = $('courseForm');
          if (f && f.reportValidity) { if (!f.reportValidity()) return; }
          saveCourseForm();
        }
      }]
    });
    const form = $('courseForm');
    if (form) form.onsubmit = (ev) => { ev.preventDefault(); saveCourseForm(); };
    setTimeout(() => { const n = $('fName'); if (n) n.focus(); }, 60);
  }
  function saveCourseForm() {
    const name = $('fName').value.trim();
    if (!name) { toast('请填课程名'); return; }
    const ps = Number($('fPeriodStart').value), pe = Number($('fPeriodEnd').value);
    if (pe < ps) { toast('结束节不能小于开始节'); return; }
    const course = {
      id: editingId || uid(), name,
      teacher: $('fTeacher').value.trim(),
      weekday: Number($('fWeekday').value),
      periodStart: ps, periodEnd: pe,
      location: $('fLocation').value.trim(),
      campus: '', category: '理论', code: '',
      startWeek: Number($('fStartWeek').value),
      endWeek: Number($('fEndWeek').value),
      parity: $('fParity').value,
      note: $('fNote').value.trim(),
      progress: $('fProgress').value.trim(),
      materials: $('fMaterials').value.trim(),
      homework: $('fHomework').value.trim()
    };
    if (editingId) {
      const old = data.courses.find(x => x.id === editingId);
      if (old) Object.assign(course, {
        progress: course.progress || old.progress,
        materials: course.materials || old.materials,
        homework: course.homework || old.homework
      });
      data.courses = data.courses.map(x => x.id === editingId ? course : x);
    } else data.courses.push(course);
    saveData(); closeModal(); refreshAll();
    toast(editingId ? '已保存' : '已添加「' + name + '」');
    editingId = null;
  }

  // ============ 渲染：假期与调课 ============
  function excNote(e) {
    const parts = [];
    if (e.courseId) {
      const c = data.courses.find(x => x.id === e.courseId);
      if (c) parts.push(c.name);
    }
    if (e.kind === '补课' && e.targetWeekday) parts.push('按' + WEEK_NAMES[e.targetWeekday] + '课表');
    if (e.note) parts.push(e.note);
    return parts.join(' · ') || '—';
  }
  function renderExceptions() {
    if (!data.exceptions.length) {
      $('excList').innerHTML = '<div class="slim-empty">还没有登记。放假如国庆、临时停课、调休补课，都在这儿加一条，课表会自动跟着变。</div>';
      return;
    }
    const list = data.exceptions.slice().sort((a, b) => a.date.localeCompare(b.date));
    $('excList').innerHTML = list.map(e => {
      const d = parseDate(e.date);
      const key = esc(e.date) + '|' + esc(e.courseId || '');
      return '<div class="exc-item">' +
        '<span class="exc-date">' + (d.getMonth() + 1) + '/' + d.getDate() +
        '<small>' + WEEK_NAMES[isoWeekday(d)] + ' · 第' + weekInfo(d).week + '周</small></span>' +
        '<span class="badge ' + (e.kind === '补课' ? 'makeup' : 'stop') + '">' + (e.kind === '补课' ? '补课' : '停课') + '</span>' +
        '<span class="exc-note">' + esc(excNote(e)) + '</span>' +
        '<span class="exc-act"><button class="link-btn del" data-exdel="' + key + '">删除</button></span>' +
        '</div>';
    }).join('');
    $('excList').querySelectorAll('[data-exdel]').forEach(b => b.onclick = () => {
      const [ds, cid] = b.dataset.exdel.split('|');
      data.exceptions = data.exceptions.filter(e => !(e.date === ds && (e.courseId || '') === cid));
      saveData(); refreshAll(); toast('已删除');
    });
  }
  function addException(exc) {
    data.exceptions = data.exceptions.filter(e =>
      !(e.date === exc.date && (e.courseId || '') === (exc.courseId || '')));
    data.exceptions.push(exc);
    saveData(); refreshAll();
  }

  function openExcForm() {
    const body = '<form id="excForm" class="modal-form">' +
      '<label class="field"><span>日期</span><input type="date" id="eDate" value="' + fmtDate(today()) + '" required></label>' +
      '<label class="field"><span>类型</span><select id="eKind">' +
      '<option value="停课">停课（这天没课）</option><option value="补课">补课（按某天课表上）</option></select></label>' +
      '<label class="field span2" id="eTargetWrap"><span>按哪天的课表</span><select id="eTarget">' +
      WEEK_NAMES.slice(1).map((w, i) => '<option value="' + (i + 1) + '">' + w + '</option>').join('') +
      '</select></label>' +
      '<label class="field span2"><span>备注</span><input type="text" id="eNote" placeholder="如 国庆假期 / 运动会"></label>' +
      '</form>';
    openModal({
      title: '登记假期或调课', body,
      buttons: [{ label: '取消' }, {
        label: '保存', primary: true, onClick: () => {
          const ds = $('eDate').value, kind = $('eKind').value;
          if (!ds) { toast('请选日期'); return; }
          const tw = kind === '补课' ? Number($('eTarget').value) : null;
          addException({ date: ds, kind, targetWeekday: tw, courseId: '', note: $('eNote').value.trim() });
          closeModal(); toast(kind === '补课' ? '已登记补课' : '已登记停课');
        }
      }]
    });
    $('eTargetWrap').style.display = 'none';
    $('eKind').onchange = () => {
      $('eTargetWrap').style.display = $('eKind').value === '补课' ? '' : 'none';
    };
    const f = $('excForm');
    if (f) f.onsubmit = (ev) => ev.preventDefault();
  }

  // ---------- 课表上直接操作 ----------
  function toggleStop(courseId, ds) {
    if (stoppedOn(courseId, ds)) {
      data.exceptions = data.exceptions.filter(e => !(e.date === ds && e.kind === '停课' && e.courseId === courseId));
      toast('已恢复这一节');
    } else {
      addException({ date: ds, kind: '停课', targetWeekday: null, courseId, note: '' });
      toast('这一节已停上');
    }
    saveData(); closeModal(); refreshAll();
  }
  function openChipDetail(courseId, ds) {
    const c = data.courses.find(x => x.id === courseId);
    if (!c) return;
    const d = parseDate(ds);
    const b0 = periodBounds(c.periodStart), b1 = periodBounds(c.periodEnd);
    const stopped = stoppedOn(courseId, ds);
    const rows = [
      ['时间', WEEK_NAMES[isoWeekday(d)] + ' ' + slotLabel(c) + '　' + b0[0] + '–' + b1[1]],
      ['地点', c.location || '未填'],
      ['教师', c.teacher || '未填'],
      ['周次', weekLabel(c) + ' 周']
    ];
    if (c.materials) rows.push(['要带', c.materials]);
    if (c.homework) rows.push(['作业', c.homework]);
    if (c.progress) rows.push(['进度', c.progress]);
    if (c.note) rows.push(['备注', c.note]);
    const body = '<div class="kv">' + rows.map(r =>
      '<div class="k">' + r[0] + '</div><div class="v">' + esc(r[1]) + '</div>').join('') + '</div>' +
      (stopped ? '<div class="notice">' + cnDate(d) + ' 这一节已经标记停上，课表和提醒都不再显示。</div>' : '');
    openModal({
      title: c.name, body,
      buttons: [
        { label: '删除课程', onClick: () => { closeModal(); confirmDeleteCourse(courseId); } },
        { label: stopped ? '恢复这一节' : '这一节停上', onClick: () => toggleStop(courseId, ds) },
        { label: '修改', onClick: () => { closeModal(); openCourseForm(courseId); } },
        { label: '关闭', primary: true }
      ]
    });
  }

  // ============ 渲染：设置 ============
  function renderPeriods() {
    const arr = getTimes();
    let h = '<div class="period-grid">';
    for (let i = 0; i < 11; i++) {
      h += '<div class="period-item"><span class="no">第' + (i + 1) + '节</span>' +
        '<span class="tg"><input type="text" inputmode="numeric" maxlength="5" id="pt_' + i + '_s" value="' + esc(arr[i][0]) + '">' +
        '<span class="sep">–</span>' +
        '<input type="text" inputmode="numeric" maxlength="5" id="pt_' + i + '_e" value="' + esc(arr[i][1]) + '"></span></div>';
    }
    $('periodTable').innerHTML = h + '</div>';
    const sm = $('periodSummary');
    if (sm) sm.textContent = '11 节 · ' + arr[0][0] + ' 开始，' + arr[arr.length - 1][1] + ' 结束';
  }
  function hhmm(v) {
    const digits = String(v || '').replace(/[^\d]/g, '');
    if (digits.length === 4) return digits.slice(0, 2) + ':' + digits.slice(2);
    const m = String(v || '').match(/^(\d{1,2}):(\d{2})$/);
    return m ? pad2(Number(m[1])) + ':' + m[2] : '';
  }
  function readPeriods() {
    const arr = getTimes().map(x => x.slice());
    for (let i = 0; i < 11; i++) {
      const s = $('pt_' + i + '_s'), e = $('pt_' + i + '_e');
      if (!s || !e) continue;
      const sv = hhmm(s.value), ev = hhmm(e.value);
      if (sv && ev) arr[i] = [sv, ev];
    }
    data.settings.periodTimes = arr;
  }
  function renderSettings() {
    const s = data.settings;
    $('sSemester').value = s.semesterStart;
    $('sLead').value = s.leadMinutes;
    $('sWeeks').value = s.maxWeeks;
    $('sVisionModel').value = s.visionModel || '';
    $('sAiContext').value = String(s.aiContext == null ? 20 : s.aiContext);
    settingsFilled = true;
    paintAIMode();
    updateAIState();
    renderPeriods();
    renderStats();
    renderStoreInfo();
  }
  function renderStats() {
    const s = data.settings;
    const wi = weekInfo(today());
    const total = Number(s.maxWeeks) || 16;
    $('statTiles').innerHTML = [
      [data.courses.length + '', '门课程', ''],
      [data.exceptions.length + '', '条假期 / 调课', ''],
      ['第 ' + wi.week + ' 周', '共 ' + total + ' 周 · ' + (wi.parity === 'odd' ? '单周' : '双周'), 'brand']
    ].map(x => '<div class="stat ' + x[2] + '"><b>' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span></div>').join('');
  }
  // 数据存在哪儿、多大、会不会丢——直接写在页面上
  function storeSizeText() {
    try {
      const n = new Blob([localStorage.getItem(STORAGE_KEY) || '']).size;
      return n ? (n / 1024).toFixed(1) + ' KB' : '—';
    } catch (e) { return '—'; }
  }
  function renderStoreInfo() {
    const el = $('storeInfo'); if (!el) return;
    el.innerHTML = '<i></i><span>已经保存到这台电脑的浏览器里（' + esc(storeSizeText()) + '）。' +
      '刷新、关电脑都还在；只有清浏览器缓存或换设备才需要用到「导出备份」。</span>';
  }

  // ============ AI 状态 ============
  // 两种模式：默认服务（地址密钥内置，界面不显示）/ 自定义（可存多套）
  function activeCustom(s) {
    s = s || data.settings;
    const list = Array.isArray(s.customs) ? s.customs : [];
    return list.find(c => c.id === s.activeCustom) || list[0] || null;
  }
  function paintAIMode() {
    const s = data.settings;
    const builtin = s.useBuiltin !== false;
    document.querySelectorAll('#aiModeSeg button').forEach(b =>
      b.classList.toggle('on', (b.dataset.mode === 'builtin') === builtin));
    $('builtinBox').hidden = !builtin;
    $('customBox').hidden = builtin;

    if (builtin) {
      $('sModel').value = s.builtinModel || '';
      $('sModel').placeholder = BUILTIN_AI.model;
      $('modelHint').textContent = '默认 ' + BUILTIN_AI.model;
    } else {
      const p = activeCustom(s);
      if (!p) { $('sModel').value = ''; $('modelHint').textContent = '先新增一个接口'; return; }
      $('customSelect').innerHTML = s.customs.map(c =>
        '<option value="' + esc(c.id) + '"' + (c.id === p.id ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('');
      $('cName').value = p.name;
      $('cBase').value = p.base;
      $('cKey').value = p.key;
      $('sModel').value = p.model;
      const dm = defaultModelFor(p.base);
      $('sModel').placeholder = dm || '拉一次列表，选一个';
      $('modelHint').textContent = dm ? '默认 ' + dm : '';
    }
  }
  function updateAIState() {
    const c = aiConfig();
    let cls = 'ai-state', txt;
    if (c.base && c.key && c.model) {
      cls += ' ok';
      txt = c.model + (c.builtin ? ' · 默认服务' : '');
    } else if (!c.builtin && (!c.base || !c.key)) {
      cls += ' err'; txt = '自定义接口没填完整';
    } else if (c.base && c.key) {
      cls += ' err'; txt = '差个模型';
    } else {
      txt = '未配置 · 用本地规则';
    }
    [['aiState', 'aiStateText'], ['aiState2', 'aiStateText2']].forEach(p => {
      const el = $(p[0]), t = $(p[1]);
      if (el) el.className = cls;
      if (t) t.textContent = txt;
    });
  }

  // 把设置页上的输入读回数据层（AI 面板是自动保存的）
  function pullAISettings() {
    if (!settingsFilled) return;
    const s = data.settings;
    const model = $('sModel') ? $('sModel').value.trim() : '';
    if ($('sVisionModel')) s.visionModel = $('sVisionModel').value.trim();
    if ($('sAiContext')) s.aiContext = Number($('sAiContext').value);
    if (s.useBuiltin !== false) {
      s.builtinModel = model;
    } else {
      const p = activeCustom(s);
      if (p && $('cName')) {
        p.name = $('cName').value.trim() || p.name;
        p.base = $('cBase').value.trim();
        p.key = $('cKey').value.trim();
        p.model = model;
      }
    }
  }

  // ============ AI 接口层 ============
  // 默认服务只要 base+model+key 三样；模型留空就走内置那个
  // 没填模型时，按地址猜一个能用的默认模型；认不出来的地址就不猜，等你刷新后自动挑第一个
  function defaultModelFor(base) {
    const b = String(base || '').toLowerCase();
    if (b.includes('sta1n')) return BUILTIN_AI.model;
    if (b.includes('deepseek')) return 'deepseek-chat';
    if (b.includes('dashscope')) return 'qwen-plus';
    if (b.includes('moonshot')) return 'moonshot-v1-8k';
    if (b.includes('bigmodel')) return 'glm-4-flash';
    if (b.includes('siliconflow')) return 'Qwen/Qwen2.5-7B-Instruct';
    if (b.includes('openai.com')) return 'gpt-4o-mini';
    if (b.includes('generativelanguage')) return 'gemini-3.1-flash-lite';
    return '';
  }
  function aiConfig() {
    const s = data.settings;
    if (s.useBuiltin !== false) {
      return {
        base: BUILTIN_AI.base,
        key: String(s.builtinKey || '').trim() || BUILTIN_AI.key,
        model: String(s.builtinModel || '').trim() || BUILTIN_AI.model,
        vision: String(s.visionModel || '').trim(),
        builtin: true
      };
    }
    const p = activeCustom(s) || { base: '', key: '', model: '' };
    const pool = Array.isArray(s.modelPool) ? s.modelPool : [];
    const base = String(p.base || '').trim();
    return {
      base,
      key: String(p.key || '').trim(),
      model: String(p.model || '').trim() || defaultModelFor(base) || (pool[0] || ''),
      vision: String(s.visionModel || '').trim(),
      builtin: false
    };
  }
  function aiEnabled() {
    const c = aiConfig();
    return !!(c.base && c.key && c.model);
  }
  function normalizeBase(raw) {
    let b = String(raw == null ? aiConfig().base : raw).trim().replace(/\/+$/, '');
    b = b.replace(/\/chat\/completions$/i, '');
    b = b.replace(/\/models$/i, '');
    // Google 的 OpenAI 兼容层必须带 /openai，只填到 /v1beta 会打到原生接口上去
    if (/generativelanguage\.googleapis\.com\/(v1beta|v1)$/i.test(b)) b = b + '/openai';
    // 直接粘了完整对话地址的，去掉多余尾巴再统一拼
    b = b.replace(/\/v1\/openai$/i, '/openai');
    return b;
  }
  function endpoint(path, rawBase) {
    const b = normalizeBase(rawBase);
    if (!b) return '';
    // 已带版本段（/v1 /v4 /compatible-mode/v1 /api/paas/v4）或 /openai 结尾，直接拼接
    if (/\/(v\d+[a-z]*|openai)$/i.test(b)) return b + '/' + path;
    return b + '/v1/' + path;
  }
  // 地址少写或多写了 /v1 是最常见的 404 来源，这里给一个备选拼法兜底（首选还是标准拼法）
  function urlCandidates(path, rawBase) {
    const b = normalizeBase(rawBase);
    const list = [];
    const add = u => { if (u && !list.includes(u)) list.push(u); };
    add(endpoint(path, b));
    add(b + '/' + path);
    if (/\/(v\d+[a-z]*|openai)$/i.test(b)) add(b.replace(/\/(v\d+[a-z]*|openai)$/i, '') + '/' + path);
    return list;
  }
  function parseModelIds(j) {
    const raw = Array.isArray(j) ? j
      : (j && (j.data || j.models || j.result)) || [];
    return raw.map(m => {
      const id = typeof m === 'string' ? m : (m && (m.id || m.name || m.model)) || '';
      return String(id).replace(/^models\//, '');
    }).filter(Boolean);
  }
  async function probe(url, opts, ms) {
    opts = opts || {};
    const ctl = new AbortController();
    const wait = ms || 15000;
    const timer = setTimeout(() => ctl.abort(), wait);
    // 外部（比如用户点了「停止」）也能掐断这次请求
    const ext = opts.signal;
    let onExt = null;
    if (ext) {
      if (ext.aborted) ctl.abort();
      else { onExt = () => ctl.abort(); ext.addEventListener('abort', onExt); }
    }
    const init = Object.assign({}, opts, { signal: ctl.signal });
    delete init.signal_ext;
    try {
      return await fetch(url, init);
    } catch (e) {
      if (e && typeof e === 'object') {
        e.timeoutMs = wait;
        e.aborted = ctl.signal.aborted;
        e.byUser = !!(ext && ext.aborted);
      }
      throw e;
    } finally {
      clearTimeout(timer);
      if (onExt && ext) ext.removeEventListener('abort', onExt);
    }
  }
  function netErrorText(e, ms) {
    const m = String((e && e.message) || e);
    if (e && e.byUser) return '已停止';
    if (/abort|timeout/i.test(m)) return '请求超时（' + Math.round(((e && e.timeoutMs) || ms || 25000) / 1000) + ' 秒没响应）';
    if (/Failed to fetch|NetworkError|Load failed|Network request failed/i.test(m))
      return '请求发不出去：地址不对、网络不通，或被浏览器拦截';
    return m;
  }

  // 有些服务商（尤其 Gemini 系）把 content 返回成数组，这里统一拼成字符串
  function pickText(msg) {
    if (!msg) return '';
    let c = msg.content;
    if (Array.isArray(c)) c = c.map(p => typeof p === 'string' ? p : ((p && (p.text || p.content)) || '')).join('');
    return c == null ? '' : String(c);
  }

  async function chat(system, user, opts) {
    opts = opts || {};
    if (!aiEnabled()) throw new Error('未配置 AI 接口');
    const cfg = aiConfig();
    const content = opts.image
      ? [{ type: 'text', text: user }, { type: 'image_url', image_url: { url: opts.image } }]
      : user;
    // 带多少条历史由设置里的「上下文」决定，不写死
    const ctxN = Math.max(0, Math.min(60, Number(data.settings.aiContext == null ? 20 : data.settings.aiContext) || 0));
    const history = ctxN ? (opts.history || []).filter(m => m && m.content).slice(-ctxN) : [];
    const body = {
      model: (opts.image && cfg.vision) || cfg.model,
      messages: [{ role: 'system', content: system }]
        .concat(history)
        .concat([{ role: 'user', content: content }]),
      temperature: opts.temp == null ? 0.7 : opts.temp
    };
    if (opts.maxTokens) body.max_tokens = opts.maxTokens;
    if (opts.json !== false) body.response_format = { type: 'json_object' };
    async function once() {
      const urls = urlCandidates('chat/completions');
      let resp = null;
      for (let i = 0; i < urls.length; i++) {
        resp = await probe(urls[i], {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
          body: JSON.stringify(body),
          signal: opts.signal
        }, opts.timeout || 45000);
        if (resp.status === 404 && i < urls.length - 1) continue;   // 换个拼法再试
        break;
      }
      if (!resp.ok) {
        const detail = (await resp.text()).slice(0, 200);
        // 部分服务商不支持 response_format（JSON 模式），去掉再试一次
        if ((resp.status === 400 || resp.status === 422) && body.response_format) {
          delete body.response_format;
          return { retry: true };
        }
        const err = new Error('HTTP ' + resp.status + ' ' + detail);
        err.status = resp.status;
        throw err;
      }
      const j = await resp.json();
      if (!j.choices || !j.choices[0]) throw new Error('接口返回格式不兼容（没有 choices）');
      return { text: pickText(j.choices[0].message) };
    }
    let r = await once();
    if (r.retry) r = await once();
    return r.text;
  }

  // ============ 连接诊断 ============
  function diagHtml(steps, tip) {
    return steps.map(s =>
      '<div class="diag-item ' + (s.ok ? 'ok' : 'bad') + '"><div class="mark">' + (s.ok ? '✓' : '✕') +
      '</div><div><b>' + esc(s.title) + '</b><span>' + esc(s.detail) + '</span></div></div>'
    ).join('') + (tip ? '<div class="diag-tip">' + tip + '</div>' : '');
  }
  const CORS_TIP = '<b>这不是密钥填错，是浏览器的安全限制。</b>纯网页（比如放在 GitHub Pages 上的版本）只能直连那些允许跨域的服务商；服务器没开跨域，浏览器就会拦掉请求，换密钥也没用。<br>' +
    '三条路：① 换一个允许网页直连的服务商；② 用带后端代理的部署版本（我可以给你做一份）；③ 不配 AI，继续用本地规则问答，功能照常。';

  async function diagnose(render) {
    const steps = [];
    const push = (ok, title, detail) => { steps.push({ ok, title, detail }); render(diagHtml(steps)); };
    const cfg = aiConfig();
    render(diagHtml([]));

    if (!cfg.base) { push(false, '配置', '接口地址还是空的，先填地址'); return; }
    if (!cfg.key) { push(false, '配置', '还差密钥：去设置里把自定义接口的密钥填上'); return; }
    if (!cfg.model) {
      // 还没模型就顺手拉一次列表，拿第一个顶上，别让用户卡在这一步
      const r = await loadModelIds(cfg);
      if (r.ids.length) {
        fillModels(r.ids);
        cfg.model = pickPreferredModel(r.ids);
        if (data.settings.useBuiltin !== false) data.settings.builtinModel = cfg.model;
        else { const p = activeCustom(); if (p) p.model = cfg.model; }
        saveData();
        if ($('sModel') && settingsFilled) $('sModel').value = cfg.model;
        push(true, '模型', '自动选了 ' + cfg.model + '（共 ' + r.ids.length + ' 个，可换）');
      } else {
        push(false, '模型', '取不到模型列表（' + r.err + '），手动填一个模型名再来');
        return;
      }
    }
    push(true, '配置', (data.settings.useBuiltin !== false ? '默认服务 · ' : '自己填的接口 · ') +
      '地址 ' + normalizeBase() + '，模型 ' + cfg.model);

    const chatUrl = endpoint('chat/completions');
    const modelsUrl = endpoint('models');
    push(true, '请求地址', chatUrl);

    // 1. 网络可达（no-cors 只测能不能连上，失败也继续用真实请求判断）
    let reachable = false;
    try {
      await probe(modelsUrl, { mode: 'no-cors', method: 'GET', cache: 'no-store' }, 12000);
      reachable = true;
      push(true, '网络连通', '能连到这个服务器');
    } catch (e) {
      push(false, '网络连通', netErrorText(e) + '（再用真实请求试一次）');
    }

    // 2. 核心：真实对话请求（跨域、密钥、模型名，一次问出来）
    let chatOk = false;
    try {
      const diagBody = {
        model: cfg.model,
        messages: [{ role: 'system', content: '只输出 JSON：{"ok":true}' }, { role: 'user', content: '回复：正常' }],
        temperature: 0.1, max_tokens: 32,
        response_format: { type: 'json_object' }
      };
      const cands = urlCandidates('chat/completions');
      let resp = null, okUrl = cands[0];
      for (let i = 0; i < cands.length; i++) {
        resp = await probe(cands[i], {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
          body: JSON.stringify(diagBody)
        }, 25000);
        if (resp.status === 404 && i < cands.length - 1) continue;
        okUrl = cands[i];
        break;
      }
      let jsonModeOff = false;
      if ((resp.status === 400 || resp.status === 422) && resp.status !== 401) {
        delete diagBody.response_format;
        jsonModeOff = true;
        resp = await probe(okUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
          body: JSON.stringify(diagBody)
        }, 25000);
      }
      if (resp.status === 401 || resp.status === 403) {
        push(false, '密钥验证', 'HTTP ' + resp.status + '：密钥无效、过期，或没有该模型的权限');
        return;
      }
      if (resp.status === 404) {
        push(false, '接口地址', 'HTTP 404：路径不对。检查地址结尾（一般是 /v1，有些是 /v4）');
        return;
      }
      if (!resp.ok) {
        push(false, '对话请求', 'HTTP ' + resp.status + ' · ' + (await resp.text()).slice(0, 180));
        return;
      }
      const j = await resp.json();
      const txt = pickText(j.choices && j.choices[0] && j.choices[0].message);
      if (txt) {
        chatOk = true;
        if (okUrl !== cands[0]) push(true, '地址已自动纠正', '实际能用的是 ' + okUrl + '（填的地址少写或多写了 /v1，我试出来了）');
        push(true, '对话实测', '模型已回复：' + String(txt).trim().slice(0, 30) +
          (jsonModeOff ? '（该服务商不支持 JSON 模式，已自动兼容）' : ''));
      } else {
        push(false, '对话实测', '返回里没有 choices[0].message.content，接口格式不兼容');
        return;
      }
    } catch (e) {
      if (reachable) {
        push(false, '跨域访问（CORS）', '服务器能连上，但浏览器不允许网页直接调用它（响应里没有 Access-Control-Allow-Origin）');
        render(diagHtml(steps, CORS_TIP));
      } else {
        push(false, '对话请求', netErrorText(e) + '。检查地址拼写、网络、是否需要代理');
      }
      return;
    }

    // 3. 模型列表（仅用于下拉选择，失败不影响使用）
    try {
      const resp = await probe(modelsUrl, {
        method: 'GET', cache: 'no-store',
        headers: { 'Authorization': 'Bearer ' + cfg.key }
      }, 15000);
      if (!resp.ok) {
        push(false, '模型列表', 'HTTP ' + resp.status + '（不影响对话，可手动填模型名）');
      } else {
        const j = await resp.json();
        const ids = [...new Set(parseModelIds(j))].sort();
        if (ids.length) {
          fillModels(ids);
          push(true, '模型列表', '获取到 ' + ids.length + ' 个，已填入模型下拉框');
          if (!ids.includes(cfg.model)) {
            if (chatOk) push(true, '模型名', '「' + cfg.model + '」不在列表里，但对话实测通过了，不影响用');
            else push(false, '模型名', '「' + cfg.model + '」不在可用列表里，建议改成 ' + ids.slice(0, 3).join(' / '));
          }
        } else push(false, '模型列表', '接口没返回列表，可手动填');
      }
    } catch (e) {
      push(false, '模型列表', '取不到列表（可能没开跨域），不影响对话，可手动填模型名');
    }
    return chatOk;
  }

  function fillModels(ids) {
    const dl = $('modelOpts');
    if (dl) dl.innerHTML = ids.map(id => '<option value="' + esc(id) + '"></option>').join('');
    // 记下来，模型框留空时自动用第一个，省得用户还得挑
    data.settings.modelPool = ids.slice(0, 60);
    saveData();
  }
  // 拉模型列表：两种拼法都试，返回 { ids, err }
  async function loadModelIds(cfg) {
    let lastErr = '';
    for (const url of urlCandidates('models')) {
      try {
        const resp = await probe(url, { method: 'GET', cache: 'no-store', headers: { Authorization: 'Bearer ' + cfg.key } }, 15000);
        if (resp.status === 401 || resp.status === 403) return { ids: [], err: '密钥没通过（HTTP ' + resp.status + '）' };
        if (!resp.ok) { lastErr = 'HTTP ' + resp.status; continue; }
        const ids = [...new Set(parseModelIds(await resp.json()))].sort();
        if (!ids.length) { lastErr = '返回里没有模型'; continue; }
        return { ids, err: '' };
      } catch (e) { lastErr = netErrorText(e); }
    }
    return { ids: [], err: lastErr || '拿不到列表' };
  }
  // 从列表里挑一个顺手的：优先内置默认模型，其次 flash / lite / chat
  function pickPreferredModel(ids) {
    const want = [BUILTIN_AI.model, 'gemini-3.1-flash-lite'];
    for (const w of want) if (ids.includes(w)) return w;
    const soft = ids.find(id => /flash|lite|mini/i.test(id));
    return soft || ids[0];
  }
  async function fetchModels() {
    pullAISettings();
    const cfg = aiConfig();
    const builtin = data.settings.useBuiltin !== false;
    if (!cfg.base) {
      toast(builtin ? '默认服务没配好' : '先填接口地址');
      const el = builtin ? $('sModel') : $('cBase');
      if (el) el.focus();
      return;
    }
    if (!cfg.key) {
      toast(builtin ? '默认服务没配好' : '还差密钥');
      if (!builtin) { const k = $('cKey'); if (k) k.focus(); }
      return;
    }
    toast('正在获取模型列表…');
    const r = await loadModelIds(cfg);
    if (!r.ids.length) { toast('刷新失败：' + r.err + '。模型名可以直接手填，不影响聊天'); return; }
    fillModels(r.ids);
    if (!$('sModel').value.trim()) $('sModel').value = pickPreferredModel(r.ids);
    pullAISettings(); saveData(); updateAIState();
    toast('拿到 ' + r.ids.length + ' 个模型，用 ' + aiConfig().model + '；点模型框可换');
  }

  // ============ 本地解析（AI 不可用时的降级路径） ============
  function looseJson(text) {
    let t = String(text || '').trim().replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
    try { return JSON.parse(t); } catch (e) { /* 继续截取 */ }
    const a = Math.min(...[t.indexOf('{'), t.indexOf('[')].filter(i => i >= 0));
    const b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']'));
    if (!isFinite(a) || b <= a) throw new Error('输出中没有 JSON');
    return JSON.parse(t.slice(a, b + 1));
  }
  function normalizeCourses(obj) {
    let arr = Array.isArray(obj) ? obj : (obj.courses || obj.data || []);
    if (!Array.isArray(arr)) throw new Error('课程列表格式应为数组');
    const out = [], errors = [];
    arr.forEach((it, i) => {
      try {
        const name = String(it.name || it.course || '').trim();
        if (!name) throw new Error('缺少课程名');
        const periods = asPeriods(it.periods || it.period || '');
        const ps = Number(it.period_start || it.periodStart) || periods[0] || 1;
        const pe = Number(it.period_end || it.periodEnd) || periods[periods.length - 1] || ps;
        let parity = String(it.parity || 'all').toLowerCase();
        if (['单', '单周'].includes(parity)) parity = 'odd';
        else if (['双', '双周'].includes(parity)) parity = 'even';
        if (!['all', 'odd', 'even'].includes(parity)) parity = 'all';
        let wd = it.weekday || it.day || '';
        if (typeof wd === 'string') { const m = wd.match(/[一二三四五六日天1-7]/); wd = m ? (WEEK_CN[m[0]] || Number(m[0])) : 0; }
        wd = Number(wd); if (!(wd >= 1 && wd <= 7)) throw new Error('星期无法识别');
        out.push({
          id: uid(), name, teacher: String(it.teacher || ''), weekday: wd,
          periodStart: ps, periodEnd: Math.max(ps, Math.min(11, pe)),
          location: String(it.location || it.place || ''),
          startWeek: Number(it.start_week || it.startWeek || 1) || 1,
          endWeek: Number(it.end_week || it.endWeek || 16) || 16,
          parity, note: String(it.note || ''),
          code: '', campus: '', category: '理论', progress: '', materials: '', homework: ''
        });
      } catch (e) { errors.push('第' + (i + 1) + '项：' + e.message); }
    });
    return { courses: out, errors };
  }

  function lcsLen(a, b) {
    const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    return dp[a.length][b.length];
  }
  function sim(a, b) { return 2 * lcsLen(a, b) / (a.length + b.length || 1); }
  function findCourse(hint) {
    hint = String(hint || '').trim(); if (!hint) return null;
    let best = null, score = 0;
    data.courses.forEach(c => {
      const s = (hint.includes(c.name) || c.name.includes(hint)) ? 1 : sim(hint, c.name);
      if (s > score) { score = s; best = c; }
    });
    return score >= 0.34 ? best : null;
  }

  function parseQueryLocal(text, base) {
    base = base || today();
    let target = new Date(base), scope = 'day', lo = 1, hi = 11, want = 'list';
    if (/后天/.test(text)) target = addDays(base, 2);
    else if (/明天|明日/.test(text)) target = addDays(base, 1);
    else if (/今天|今日/.test(text)) target = new Date(base);
    else {
      const mon = mondayOf(base), nextWeek = /下周|下星期/.test(text);
      const m = text.match(/(?:周|星期|礼拜)\s*([一二三四五六日天1-7])/);
      if (m) target = addDays(nextWeek ? addDays(mon, 7) : mon, (WEEK_CN[m[1]] || Number(m[1])) - 1);
      else if (/本周|这周|这一周/.test(text)) { target = new Date(mon); scope = 'week'; }
    }
    if (/上午/.test(text)) { lo = 1; hi = 4; }
    else if (/下午/.test(text)) { lo = 5; hi = 8; }
    else if (/晚上/.test(text)) { lo = 9; hi = 11; }
    const m = text.match(/第\s*(\d{1,2})\s*节/); if (m) { lo = hi = Number(m[1]); }
    if (/几节|多少节|有几节课/.test(text)) want = 'count';
    else if (/几点|什么时候|时间/.test(text)) want = 'time';
    return { scope, date: fmtDate(target), periodRange: [lo, hi], course: null, want };
  }
  // 把本周实际排课整理成一段文字，喂给 AI 当背景，回答才不会瞎编
  function scheduleContext() {
    const mon = mondayOf(today());
    const wi = weekInfo(today());
    const lines = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(mon, i);
      const list = coursesOn(d);
      lines.push(WEEK_NAMES[i + 1] + '：' + (list.length
        ? list.map(e => '第' + e.periodStart + '-' + e.periodEnd + '节 ' + e.start + '-' + e.end + ' ' +
          e.course.name + (e.course.teacher ? '（' + e.course.teacher + '）' : '') + ' ' + placeOf(e.course)).join('；')
        : '没课'));
    }
    const t = getTimes();
    const s = data.settings;
    // 课程里记过的信息，AI 要张口就能说出来，不用再让用户问一遍
    const recs = data.courses
      .filter(c => c.materials || c.homework || c.progress || c.note)
      .slice(0, 20)
      .map(c => c.name + '（' + WEEK_NAMES[c.weekday] + '）' + [
        c.materials ? '要带 ' + c.materials : '',
        c.homework ? '作业 ' + c.homework : '',
        c.progress ? '进度 ' + c.progress : '',
        c.note ? '备注 ' + c.note : ''
      ].filter(Boolean).join('，'));
    // 全部课程写清楚周次和单双周，AI 自己就能推算出「下周」「第 9 周」这类问题
    const all = data.courses.slice().sort((a, b) => a.weekday - b.weekday || a.periodStart - b.periodStart)
      .map(c => '· ' + c.name + '　' + WEEK_NAMES[c.weekday] + ' 第' + c.periodStart +
        (c.periodEnd !== c.periodStart ? '-' + c.periodEnd : '') + ' 节　' + weekLabel(c) + '周' +
        (c.teacher ? '　' + c.teacher : '') + '　' + placeOf(c));
    return '今天是 ' + fmtDate(today()) + '（' + WEEK_NAMES[isoWeekday(today())] + '），本学期第 ' + wi.week +
      ' 周，' + (wi.parity === 'odd' ? '单周' : '双周') + '。\n' +
      '设置：课前提醒提前 ' + s.leadMinutes + ' 分钟，学期共 ' + s.maxWeeks + ' 周，开学第一周周一 ' + s.semesterStart +
      '，第1节 ' + t[0][0] + '-' + t[0][1] + '，第11节 ' + t[10][0] + '-' + t[10][1] + '。\n' +
      '作息：' + t.map((x, i) => (i + 1) + ':' + x[0] + '-' + x[1]).join('，') + '\n' +
      '本周实际课表：\n' + lines.join('\n') +
      '\n全部课程（含起止周、单双周）：\n' + (all.length ? all.join('\n') : '（课表还是空的）') +
      (recs.length ? '\n课程里已记的信息：\n' + recs.join('\n') : '');
  }
  function normCond(q) {
    const pr = q.period_range || q.periodRange || [1, 11];
    return {
      scope: q.scope === 'week' ? 'week' : 'day',
      date: /^\d{4}-\d{2}-\d{2}$/.test(q.date || '') ? q.date : fmtDate(today()),
      periodRange: [Number(pr[0]) || 1, Number(pr[1]) || 11],
      course: q.course || null,
      want: q.want || 'list'
    };
  }
  // 本轮这句已经作为 user 消息单独发出去了，历史里要去掉它，避免重复
  function historyBefore(text) {
    const h = aiHistory.slice();
    if (h.length && h[h.length - 1].role === 'user' && h[h.length - 1].content === text) h.pop();
    return h;
  }
  // 指代词：这时候不该要求用户再报一遍课名，用当前在聊的那门课（或下一节课）顶上
  const PRONOUN = /这节|这门|这个课|该课|刚才|刚刚|那门|它|这门课|上面的/;
  function aiFocusCourse() {
    return aiFocusId ? data.courses.find(c => c.id === aiFocusId) : null;
  }
  function resolveCourse(hint) {
    const h = String(hint || '').trim();
    if (h && !PRONOUN.test(h)) {
      const c = findCourse(h);
      if (c) return c;
    }
    const f = aiFocusCourse();
    if (f) return f;
    const n = nextCourse(new Date());
    return n ? n.course : null;
  }
  const ACTION_LABEL = { progress: '进度', materials: '携带要求', homework: '作业', location: '地点', note: '备注' };
  const SETTING_LABEL = { leadMinutes: '课前提醒', maxWeeks: '学期周数', semesterStart: '开学日期' };
  const SETTING_UNIT = { leadMinutes: ' 分钟', maxWeeks: ' 周' };
  function normWeekday(v) {
    if (v == null || v === '') return 1;
    if (typeof v === 'number') return Math.min(7, Math.max(1, Math.round(v)));
    const m = String(v).match(/[一二三四五六日天1-7]/);
    return m ? (WEEK_CN[m[0]] || Number(m[0]) || 1) : 1;
  }
  function normParity(v) {
    const p = String(v == null ? 'all' : v).toLowerCase();
    if (['单', '单周', 'odd'].includes(p)) return 'odd';
    if (['双', '双周', 'even'].includes(p)) return 'even';
    return 'all';
  }
  function normTime(v) {
    const d = String(v == null ? '' : v).replace(/[^\d]/g, '');
    if (d.length === 4) return d.slice(0, 2) + ':' + d.slice(2);
    if (d.length === 3) return '0' + d.slice(0, 1) + ':' + d.slice(1);
    return '';
  }
  function buildActions(o) {
    let items = [];
    if (Array.isArray(o.writes)) items = o.writes;
    else if (o.write) items = [o.write];
    else if (o.action) items = [o];
    const out = [];
    items.forEach(it => {
      if (!it) return;
      const act = String(it.action || '');
      if (ACTION_LABEL[act]) {
        const c = resolveCourse(it.course);
        let val = cleanValue(it.value || '');
        // 「要带三本书」这种把动词一起抽进来，去掉前缀再存，免得详情里出现「要带 要带三本书」
        if (act === 'materials') val = val.replace(/^(?:要带|需要带|带上|带|准备)(?:一下)?[：:，,\s]*/, '').trim();
        if (act === 'homework') val = val.replace(/^(?:就是|是|为)[：:，,\s]*/, '').trim();
        if (!c || !val) return;
        out.push({ action: act, courseId: c.id, courseName: c.name, value: val });
      } else if (act === 'exception') {
        const d = /^\d{4}-\d{2}-\d{2}$/.test(it.date || '') ? it.date : fmtDate(today());
        const tw = it.target_weekday ? Number(it.target_weekday) : null;
        out.push({ action: 'exception', kind: it.kind || '停课', date: d, targetWeekday: tw, value: '' });
      } else if (act === 'settings') {
        const f = String(it.field || '').trim();
        if (!SETTING_LABEL[f]) return;
        let val = String(it.value == null ? '' : it.value).trim();
        if (f === 'semesterStart') {
          const m = val.match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
          if (!m) return;
          val = m[1] + '-' + pad2(Number(m[2])) + '-' + pad2(Number(m[3]));
        } else {
          const n = Number(val.replace(/[^\d.]/g, ''));
          if (!n || n <= 0) return;
          val = String(Math.round(n));
        }
        out.push({ action: 'settings', field: f, value: val });
      } else if (act === 'period') {
        const n = Number(it.period || it.index);
        const s = normTime(it.start), e = normTime(it.end);
        if (!(n >= 1 && n <= 11) || !s || !e) return;
        out.push({ action: 'period', period: n, start: s, end: e });
      } else if (act === 'addCourse') {
        const name = String(it.name || it.course || '').trim();
        if (!name) return;
        const ps = Math.min(11, Math.max(1, Number(it.period_start || it.periodStart) || 1));
        const pe = Math.min(11, Math.max(ps, Number(it.period_end || it.periodEnd) || ps));
        out.push({
          action: 'addCourse', name, teacher: String(it.teacher || ''),
          weekday: normWeekday(it.weekday), periodStart: ps, periodEnd: pe,
          location: String(it.location || ''),
          startWeek: Number(it.start_week || it.startWeek) || 1,
          endWeek: Number(it.end_week || it.endWeek) || (Number(data.settings.maxWeeks) || 16),
          parity: normParity(it.parity)
        });
      } else if (act === 'delCourse') {
        const c = findCourse(it.course || it.name);
        if (!c) return;
        out.push({ action: 'delCourse', courseId: c.id, courseName: c.name });
      } else if (act === 'editCourse') {
        const c = findCourse(it.course || it.name);
        if (!c) return;
        const ch = {};
        if (it.weekday != null && it.weekday !== '') ch.weekday = normWeekday(it.weekday);
        const ps = it.period_start != null ? it.period_start : it.periodStart;
        const pe = it.period_end != null ? it.period_end : it.periodEnd;
        if (ps != null && ps !== '') ch.periodStart = Math.min(11, Math.max(1, Number(ps)));
        if (pe != null && pe !== '') ch.periodEnd = Math.min(11, Math.max(1, Number(pe)));
        if (it.location) ch.location = String(it.location);
        if (it.teacher) ch.teacher = String(it.teacher);
        if (it.new_name) ch.name = String(it.new_name);
        if (!Object.keys(ch).length) return;
        out.push({ action: 'editCourse', courseId: c.id, courseName: c.name, changes: ch });
      }
    });
    return out;
  }
  function actionValue(a) {
    if (a.action === 'exception') {
      return a.date + ' ' + a.kind + (a.targetWeekday ? '（按' + WEEK_NAMES[a.targetWeekday] + '课表）' : '');
    }
    if (a.action === 'settings') return a.value + (SETTING_UNIT[a.field] || '');
    if (a.action === 'period') return a.start + '–' + a.end;
    if (a.action === 'addCourse') {
      return a.name + '　' + WEEK_NAMES[a.weekday] + ' 第' + a.periodStart +
        (a.periodEnd !== a.periodStart ? '-' + a.periodEnd : '') + ' 节　' + (a.location || '地点未填');
    }
    if (a.action === 'delCourse') return a.courseName + '（整门删掉）';
    if (a.action === 'editCourse') {
      const c = a.changes, parts = [];
      if (c.weekday) parts.push('改到' + WEEK_NAMES[c.weekday]);
      if (c.periodStart) parts.push('第' + c.periodStart + (c.periodEnd ? '-' + c.periodEnd : '') + '节');
      if (c.location) parts.push('地点 ' + c.location);
      if (c.teacher) parts.push('教师 ' + c.teacher);
      if (c.name) parts.push('改名 ' + c.name);
      return a.courseName + ' → ' + parts.join('，');
    }
    return a.value;
  }
  function actionRowLabel(a) {
    if (a.action === 'exception') return a.kind;
    if (a.action === 'settings') return SETTING_LABEL[a.field] || '设置';
    if (a.action === 'period') return '第 ' + a.period + ' 节时间';
    if (a.action === 'addCourse') return '新增课程';
    if (a.action === 'delCourse') return '删除课程';
    if (a.action === 'editCourse') return '修改课程';
    return ACTION_LABEL[a.action] || a.action;
  }
  function actionTitle(list) {
    if (list.length === 1) {
      const a = list[0];
      if (a.action === 'settings') return '改「' + SETTING_LABEL[a.field] + '」';
      if (a.action === 'period') return '改第 ' + a.period + ' 节的上课时间';
      if (a.action === 'addCourse') return '新增课程「' + a.name + '」';
      if (a.action === 'delCourse') return '删除「' + a.courseName + '」';
      if (a.action === 'editCourse') return '修改「' + a.courseName + '」';
      if (a.action === 'exception') return '登记' + a.kind;
    }
    const same = list.every(a => a.courseId && a.courseId === list[0].courseId);
    if (same) return '记到「' + list[0].courseName + '」';
    return '一次改 ' + list.length + ' 项';
  }
  // 刚刚写进去的东西，作为背景给 AI，追问「记哪了」才答得出来
  function recentWritesText() {
    return aiLastWrites.slice(-4).map(w => w.kind === 'exception'
      ? w.date + ' ' + w.value
      : (w.courseName ? w.courseName + ' 的' + (ACTION_LABEL[w.field] || SETTING_LABEL[w.field] || w.field) + ' = ' + w.value
        : w.value)).join('；');
  }
  // 一轮对话：模型自由回话，顺带决定要不要动手改、要不要摆卡片。
  // 不再让它先做「意图分类」——那样每句话都被塞进几个模板里，像关键词机器人。
  function courseFacts() {
    const names = [...new Set(data.courses.map(c => c.name))];
    return names.length ? names.join('、') : '（课表为空）';
  }
  function turnSystem() {
    const focus = aiFocusCourse();
    const rw = recentWritesText();
    return [
      '你是「智能课表助手」里那个人。用户是在跟你聊天：问课表、让你改东西、聊学习、随口说两句，都算。',
      '说话方式：像同学讲话，短句、口语、有判断；不要客套开场，不要 markdown 的标题和列表符号，不要说「作为 AI」「我是语言模型」。',
      '用户问什么就答什么。跟课表无关的话题也正常聊，别硬拉回课表，也别每次都推销你的功能。',
      '数据里有的以数据为准，别编。数据里没有的（成绩、老师电话、教室有没有插座），就说不知道。',
      '',
      '===== 你能看到的数据 =====',
      scheduleContext(),
      '课程名清单：' + courseFacts(),
      focus ? '当前在聊的课：' + focus.name + '（' + placeOf(focus) + '，' + WEEK_NAMES[focus.weekday] + ' 第' +
        focus.periodStart + '-' + focus.periodEnd + '节，' + weekLabel(focus) + '周）' : '',
      rw ? '刚写进去的记录：' + rw : '',
      '',
      '===== 你能动手做的事 =====',
      '用户要你改数据时，把动作放进 actions。它不会立刻生效——前端会弹一张确认卡，用户点了才写。可用 action：',
      '· progress / materials / homework / location / note：记课程信息，需要 course（课程名，指代时写「当前」）+ value',
      '· exception：停课或补课，需要 kind(停课|补课) + date(YYYY-MM-DD)；补课再加 target_weekday(1-7)',
      '· settings：需要 field(leadMinutes 课前提醒分钟 | maxWeeks 学期周数 | semesterStart 开学第一周周一) + value',
      '· period：改某节上下课时间，需要 period(1-11) + start(HH:MM) + end(HH:MM)',
      '· addCourse：name + weekday(1-7) + period_start + period_end（可选 location/teacher/start_week/end_week/parity）',
      '· delCourse：course',
      '· editCourse：course + 要改的项（weekday/period_start/period_end/location/teacher/new_name）',
      '一条消息里可以有多件事，actions 就放多条。',
      '',
      '===== 输出格式 =====',
      '只输出一个 JSON 对象，前后不要任何解释文字：',
      '{"reply":"你要说的话","actions":[],"show":null}',
      '· reply：自由发挥，长短随意，可以分几段。这是用户真正看到的那句话，别为了格式把它写成干巴巴的一句。',
      '· actions：不用改数据就给空数组。注意只有 actions 会真落库，所以 reply 里不能说「已经改好了」，要说「确认一下，点了我就改」。',
      '· show：想让用户直接看张卡片就给，其余给 null。可选 {"kind":"day","date":"YYYY-MM-DD"}、{"kind":"week"}、{"kind":"course","course":"课程名"}。',
      '· 做不到的事直说，别绕圈子，也别编一个「已处理」。'
    ].filter(Boolean).join('\n');
  }
  function parseTurn(raw) {
    let o = null;
    try { o = looseJson(raw); } catch (e) { o = null; }
    if (!o || typeof o !== 'object' || Array.isArray(o)) {
      return { reply: String(raw || '').replace(/^```[a-z]*\s*|```$/g, '').trim() };
    }
    let reply = o.reply != null ? o.reply : (o.answer != null ? o.answer : '');
    if (Array.isArray(reply)) reply = reply.join('\n');
    if (typeof reply !== 'string') reply = '';
    const acts = Array.isArray(o.actions) ? o.actions : (o.actions ? [o.actions] : (o.writes || []));
    return {
      reply: reply.replace(/^```[a-z]*\s*|```$/g, '').trim(),
      actions: buildActions({ writes: acts }),
      show: (o.show && typeof o.show === 'object') ? o.show : null,
      focus: o.focus || null
    };
  }
  async function llmTurn(text, signal) {
    const sys = turnSystem();
    try {
      return parseTurn(await chat(sys, text, { history: historyBefore(text), timeout: 40000, signal }));
    } catch (e) {
      if (e && e.byUser) throw e;
      const m = String((e && e.message) || e);
      // 超时或网络抽风：去掉历史再要一次，别一次失败就判死刑
      if (!/abort|Failed to fetch|NetworkError|Load failed|Network request failed/i.test(m)) throw e;
      try {
        return parseTurn(await chat(sys, text, { timeout: 25000, signal }));
      } catch (e2) {
        if (e2 && e2.byUser) throw e2;
        const m2 = String((e2 && e2.message) || e2);
        if (/abort/i.test(m2)) { const err = new Error('timeout'); err.timeoutMs = 65000; throw err; }
        throw e2;
      }
    }
  }
  function periodRangeLabel(lo, hi) {
    if (lo === 1 && hi === 4) return '上午';
    if (lo === 5 && hi === 8) return '下午';
    if (lo === 9 && hi === 11) return '晚上';
    if (lo === 1 && hi === 11) return '';
    if (lo === hi) return '第 ' + lo + ' 节';
    return '第 ' + lo + '-' + hi + ' 节';
  }
  function lessonLine(e) {
    const c = e.course;
    return WEEK_NAMES[isoWeekday(parseDate(e.date))] + ' ' + e.start + '-' + e.end + '　' + c.name +
      (c.teacher ? '（' + c.teacher + '）' : '') + '　' + placeOf(c) + '　' + weekLabel(c);
  }
  function entriesOf(cond) {
    const d = parseDate(cond.date);
    const days = cond.scope === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(mondayOf(d), i)) : [d];
    const [lo, hi] = cond.periodRange;
    let list = days.flatMap(x => coursesOn(x)).filter(e => e.periodStart <= hi && e.periodEnd >= lo);
    if (cond.course) {
      const c = findCourse(cond.course) || (PRONOUN.test(cond.course) ? aiFocusCourse() : null);
      list = c ? list.filter(e => e.course.name === c.name) : [];
    }
    return list;
  }
  function condHead(cond) {
    const d = parseDate(cond.date);
    const [lo, hi] = cond.periodRange;
    const isToday = cond.scope !== 'week' && fmtDate(d) === fmtDate(today());
    const scopeTxt = cond.scope === 'week'
      ? '本周（第 ' + weekInfo(mondayOf(d)).week + ' 周）'
      : (isToday ? '今天（' + cnDate(d) + ' ' + WEEK_NAMES[isoWeekday(d)] + '）'
        : cnDate(d) + ' ' + WEEK_NAMES[isoWeekday(d)]);
    return scopeTxt + periodRangeLabel(lo, hi);
  }
  function answerQuery(cond) {
    const list = entriesOf(cond);
    const head = condHead(cond);
    if (cond.want === 'count') {
      return head + '共 ' + list.length + ' 节课。' + (list.length ? '要明细的话问「' + (cond.scope === 'week' ? '本周' : '这天') + '有什么课」。' : '');
    }
    if (!list.length) return head + '没有课。';
    return head + '有 ' + list.length + ' 节课：\n' + list.map(lessonLine).join('\n');
  }

  function cleanValue(v) {
    return String(v || '').trim().replace(/^(?:更新为|更新到|修改为|改为|改到|更新|修改|设置|变成|是|为|到)+/, '').trim();
  }
  function parseWriteLocal(text) {
    const mon = mondayOf(today());
    let m = text.match(/([一二三四五六日天])\s*(?:停课|不上课|没课)/);
    if (m) {
      const d = addDays(mon, WEEK_CN[m[1]] - 1);
      return [{ action: 'exception', kind: '停课', date: fmtDate(d), targetWeekday: null, value: '' }];
    }
    m = text.match(/([一二三四五六日天])\s*(?:上|改上|补)\s*([一二三四五六日天])\s*的?课/);
    if (m) {
      const d = addDays(mon, WEEK_CN[m[1]] - 1), tw = WEEK_CN[m[2]];
      return [{ action: 'exception', kind: '补课', date: fmtDate(d), targetWeekday: tw, value: '' }];
    }
    // 设置类：提醒分钟数、学期总周数
    m = text.match(/(?:提前|课前|提醒)[^0-9]{0,8}(\d{1,3})\s*分钟/);
    if (m) return buildActions({ writes: [{ action: 'settings', field: 'leadMinutes', value: m[1] }] });
    m = text.match(/(?:总周数|学期|一共|共)[^0-9]{0,8}(\d{1,2})\s*(?:周|个星期)/);
    if (m) return buildActions({ writes: [{ action: 'settings', field: 'maxWeeks', value: m[1] }] });
    const out = [];
    // 「数学的进度到第三章」这种带课名的
    const withCourse = [
      [/(.+?)(?:的)?(?:地点|教室)\s*(?:改为|改到|在|是)\s*(.+)/, 'location'],
      [/(.+?)(?:的)?(?:进度|学到|讲到|上到)\s*(.+)/, 'progress'],
      [/(.+?)(?:的)?备注\s*[:：]?\s*(.+)/, 'note'],
      [/(.+?)(?:的)?作业\s*[:：]?\s*(.+)/, 'homework']
    ];
    for (const [re, action] of withCourse) {
      const mm = text.match(re); if (!mm) continue;
      const hint = mm[1].trim().replace(/^[，。把将请帮我\s]+/, ''), val = cleanValue(mm[2]);
      if (!val) continue;
      const c = findCourse(hint);
      if (c) { out.push({ action, courseId: c.id, courseName: c.name, value: val }); return out; }
    }
    // 没有课名的：携带要求 / 作业 / 进度，靠上下文或下一节课定位
    m = text.match(/(?:要带|需要带|带上|带)\s*([^，。；;]+)/);
    if (m && cleanValue(m[1])) out.push({ action: 'materials', course: null, value: cleanValue(m[1]) });
    m = text.match(/作业\s*(?:是|为|[:：])?\s*([^，。；;]+)/);
    if (m && cleanValue(m[1])) out.push({ action: 'homework', course: null, value: cleanValue(m[1]) });
    if (/检查作业/.test(text) && !out.some(a => a.action === 'homework')) out.push({ action: 'homework', course: null, value: '检查作业' });
    if (!out.length) {
      m = text.match(/(?:进度|学到|讲到|上到)\s*[:：]?\s*([^，。；;]+)/);
      if (m && cleanValue(m[1])) out.push({ action: 'progress', course: null, value: cleanValue(m[1]) });
    }
    return out.length ? buildActions({ writes: out }) : [];
  }
  async function llmWrite(text, signal) {
    const names = [...new Set(data.courses.map(c => c.name))].join('、') || '（课表为空）';
    const focus = aiFocusCourse();
    const sys = '你是课表信息写入解析器，把一句话转成结构化更新，只输出 JSON，不要解释。今天是 ' + fmtDate(today()) +
      '，课表里的课程：' + names + '。' + (focus ? '当前在聊的课：' + focus.name + '。' : '') +
      '字段：writes 数组，每项 {action, course, value, kind, date, target_weekday, field, period, start, end, name, weekday, period_start, period_end, location, start_week, end_week, parity, new_name}。' +
      'action 可选：progress/materials/homework/location/note（记课程信息）；exception（停课补课）；' +
      'settings（field 取 leadMinutes|maxWeeks|semesterStart）；period（改第几节时间）；' +
      'addCourse / delCourse / editCourse（增删改课程）。' +
      '「这节课/这门课」指当前在聊的课，course 写「当前」。' +
      'value 必须逐字照抄用户原话里的内容，不要改写、不要补字、不要意译。只输出 JSON。';
    let o = null;
    try { o = looseJson(await chat(sys, text, { history: historyBefore(text), signal })); } catch (e) { return []; }
    return buildActions(o || {});
  }
  function applyAction(a) {
    if (a.action === 'exception') {
      data.exceptions = data.exceptions.filter(x => x.date !== a.date);
      data.exceptions.push({ date: a.date, kind: a.kind, targetWeekday: a.targetWeekday, note: '' });
      return { ok: true, action: 'exception', kind: 'exception', date: a.date, field: 'exception', value: a.kind + ' ' + a.date, text: a.date + ' 已登记' + a.kind };
    }
    if (a.action === 'settings') {
      const v = a.field === 'semesterStart' ? a.value : Number(a.value);
      if (a.field === 'leadMinutes' || a.field === 'maxWeeks') {
        if (!(v > 0)) return { ok: false, text: '数值不对，没改。' };
        data.settings[a.field] = Math.round(v);
      } else if (a.field === 'semesterStart') {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { ok: false, text: '日期没认出来，没改。' };
        data.settings.semesterStart = v;
      } else return { ok: false, text: '这个设置我还改不了。' };
      const shown = a.field === 'semesterStart' ? v : v + (SETTING_UNIT[a.field] || '');
      return {
        ok: true, action: 'settings', field: a.field, value: String(v), setting: true,
        text: SETTING_LABEL[a.field] + '已改成 ' + shown
      };
    }
    if (a.action === 'period') {
      const arr = getTimes().map(x => x.slice());
      arr[a.period - 1] = [a.start, a.end];
      data.settings.periodTimes = arr;
      return {
        ok: true, action: 'period', field: 'periodTime', setting: true, value: a.start + '–' + a.end,
        text: '第 ' + a.period + ' 节改成 ' + a.start + '–' + a.end
      };
    }
    if (a.action === 'addCourse') {
      const c = {
        id: uid(), name: a.name, code: '', teacher: a.teacher || '',
        weekday: a.weekday, periodStart: a.periodStart, periodEnd: a.periodEnd,
        location: a.location || '', campus: '', category: '理论',
        startWeek: a.startWeek, endWeek: a.endWeek, parity: a.parity,
        note: '', progress: '', materials: '', homework: ''
      };
      data.courses.push(c);
      return {
        ok: true, action: 'addCourse', courseId: c.id, courseName: c.name, field: 'course',
        value: WEEK_NAMES[c.weekday] + ' 第' + c.periodStart + '-' + c.periodEnd + '节',
        text: '已新增「' + c.name + '」：' + WEEK_NAMES[c.weekday] + ' 第' + c.periodStart +
          (c.periodEnd !== c.periodStart ? '-' + c.periodEnd : '') + ' 节' + (c.location ? '，' + c.location : '')
      };
    }
    if (a.action === 'delCourse') {
      const c = data.courses.find(x => x.id === a.courseId);
      if (!c) return { ok: false, text: '找不到这门课，没删。' };
      data.courses = data.courses.filter(x => x.id !== a.courseId);
      if (aiFocusId === a.courseId) aiFocusId = null;
      return { ok: true, action: 'delCourse', courseName: c.name, field: 'delete', value: c.name, text: '已删除「' + c.name + '」' };
    }
    if (a.action === 'editCourse') {
      const c = data.courses.find(x => x.id === a.courseId);
      if (!c) return { ok: false, text: '找不到这门课，没改。' };
      Object.assign(c, a.changes);
      if (c.periodEnd < c.periodStart) c.periodEnd = c.periodStart;
      return {
        ok: true, action: 'editCourse', courseId: c.id, courseName: c.name, field: 'course', value: actionValue(a),
        text: '已改「' + c.name + '」：' + actionValue(a).replace(a.courseName + ' → ', '')
      };
    }
    const c = data.courses.find(x => x.id === a.courseId);
    if (!c) return { ok: false, text: '找不到对应课程，未写入。' };
    c[a.action] = a.value;
    return {
      ok: true, action: a.action, courseId: c.id, courseName: c.name, field: a.action, value: a.value,
      text: '「' + c.name + '」的' + ACTION_LABEL[a.action] + '已更新为：' + a.value
    };
  }
  function applyActions(list) {
    const res = list.map(applyAction);
    saveData(); refreshAll();
    if (settingsFilled && res.some(r => r.ok && r.setting)) renderSettings();
    return res;
  }
  function logAI(q, a, tag) {
    const box = $('aiLog');
    const div = document.createElement('div'); div.className = 'log-block';
    div.innerHTML = (q ? '<div class="log-q">' + esc(q) + '</div>' : '') +
      '<div class="log-tag">' + esc(tag) + '</div>' +
      '<div class="log-a">' + esc(a) + '</div>';
    box.appendChild(div); box.scrollTop = box.scrollHeight;
  }

  // ============ 对话卡片 ============
  function courseCardItem(e) {
    const c = e.course;
    const d = parseDate(e.date);
    return '<div class="aib-item c' + colorIndex(c.name) + '">' +
      '<div class="aib-time"><b>' + esc(e.start) + '</b><span>' + esc(e.end) + '</span></div>' +
      '<div class="aib-body"><div class="aib-name">' + esc(c.name) + '</div>' +
      '<div class="aib-meta">' + esc(placeOf(c)) + (c.teacher ? ' · ' + esc(c.teacher) : '') +
      ' · ' + WEEK_NAMES[isoWeekday(d)] + ' 第' + c.periodStart + (c.periodEnd !== c.periodStart ? '-' + c.periodEnd : '') + '节</div></div>' +
      '<div class="aib-week">' + esc(weekLabel(c)) + '</div></div>';
  }
  function queryCard(cond) {
    const list = entriesOf(cond);
    const head = condHead(cond);
    if (!list.length) {
      return '<div class="aib"><div class="aib-head"><b>' + esc(head) + '</b><span>没课</span></div></div>';
    }
    if (cond.scope === 'week') {
      const mon = mondayOf(parseDate(cond.date));
      const cols = [];
      for (let i = 0; i < 7; i++) {
        const d = addDays(mon, i);
        const arr = list.filter(e => e.date === fmtDate(d));
        const isT = fmtDate(d) === fmtDate(today());
        cols.push('<div class="aib-col' + (isT ? ' today' : '') + '">' +
          '<div class="aib-col-h">' + WEEK_NAMES[i + 1].replace('周', '') + '</div>' +
          (arr.length ? arr.slice(0, 3).map(e =>
            '<div class="aib-mini c' + colorIndex(e.course.name) + '" title="' + esc(e.course.name + ' ' + e.start + '-' + e.end + ' ' + placeOf(e.course)) + '">' + esc(e.course.name) + '</div>').join('') +
            (arr.length > 3 ? '<div class="aib-more">+' + (arr.length - 3) + '</div>' : '')
            : '<div class="aib-none">—</div>') + '</div>');
      }
      return '<div class="aib aib-weekcard"><div class="aib-head"><b>' + esc(head) + '</b><span>共 ' + list.length + ' 节</span></div>' +
        '<div class="aib-grid">' + cols.join('') + '</div></div>';
    }
    const sorted = list.slice().sort((a, b) => a.periodStart - b.periodStart);
    return '<div class="aib"><div class="aib-head"><b>' + esc(head) + '</b><span>' + list.length + ' 节</span></div>' +
      '<div class="aib-list">' + sorted.map(courseCardItem).join('') + '</div></div>';
  }
  function writeCard(list) {
    const id = 'k' + (++aiCardSeq);
    aiCards[id] = list;
    const rows = list.map(a =>
      '<div class="aib-row"><span>' + esc(actionRowLabel(a)) + '</span>' +
      '<b>' + esc(actionValue(a)) + '</b></div>').join('');
    return '<div class="aib aib-write" data-card="' + id + '">' +
      '<div class="aib-head"><b>' + esc(actionTitle(list)) + '</b><span>待确认</span></div>' +
      '<div class="aib-rows">' + rows + '</div>' +
      '<div class="aib-actions">' +
      '<button class="btn btn-sm btn-primary" data-ai-ok="' + id + '">确认写入</button>' +
      '<button class="btn btn-sm" data-ai-no="' + id + '">取消</button></div></div>';
  }
  // 写完之后给一张「写哪儿了 + 怎么去看」的收尾卡，而不是只留一行灰字
  function writeResultHTML(res) {
    const ok = res.filter(r => r.ok), bad = res.filter(r => !r.ok);
    const first = ok.find(r => r.courseId);
    const isSetting = ok.some(r => r.setting);
    let path = '';
    if (ok.length) {
      if (first && first.field === 'course' && first.action === 'addCourse') path = '这门课已经进课表了，' + first.value + '。去「课程」页或课表都能看到。';
      else if (first && first.field === 'course' && first.action === 'editCourse') path = '改的是「' + first.courseName + '」的时间或地点，课表和详情都已更新。';
      else if (first && first.field === 'delete') path = '这门课已经从课表里移掉了。';
      else if (first) path = '存进了课程「' + first.courseName + '」的' + ACTION_LABEL[first.field] + '一栏。去「课程」页点这门课可以看和改，课表里点这块也会显示。';
      else if (isSetting) path = '设置已经生效，倒计时、周次和提醒都按新值算了。';
      else path = '存进了「课程 → 假期与调课」，课表对应那天会跟着变。';
    }
    return '<div class="aib-result">' +
      '<div class="aib-done-list">' +
      ok.map(r => '<div>✓ ' + esc(r.text) + '</div>').join('') +
      bad.map(r => '<div class="bad">✗ ' + esc(r.text) + '</div>').join('') +
      '</div>' +
      (ok.length ? '<div class="aib-path">' + esc(path) + '</div>' : '') +
      '<div class="aib-actions">' +
      (first && first.action !== 'delCourse'
        ? '<button class="btn btn-sm btn-primary" data-open-course="' + esc(first.courseId) + '">打开「' + esc(first.courseName) + '」看看</button>'
        : '') +
      (isSetting ? '<button class="btn btn-sm btn-primary" data-goto-settings="1">去设置看看</button>' : '') +
      '<button class="btn btn-sm" data-goto-timetable="1">去课表</button>' +
      '</div></div>';
  }
  // 问「这门课记了什么 / 记哪了」时回一张课程信息卡
  function infoCard(c) {
    const rows = [
      ['时间', WEEK_NAMES[c.weekday] + ' ' + slotLabel(c)],
      ['地点', c.location || '未填'],
      ['教师', c.teacher || '未填'],
      ['周次', weekLabel(c) + ' 周']
    ];
    [['materials', '要带'], ['homework', '作业'], ['progress', '进度'], ['note', '备注']].forEach(p => {
      if (c[p[0]]) rows.push([p[1], c[p[0]]]);
    });
    const empty = !c.materials && !c.homework && !c.progress && !c.note;
    return '<div class="aib aib-info">' +
      '<div class="aib-head"><b>' + esc(c.name) + '</b><span>课程信息</span></div>' +
      '<div class="aib-rows">' + rows.map(r =>
        '<div class="aib-row"><span>' + r[0] + '</span><b>' + esc(r[1]) + '</b></div>').join('') + '</div>' +
      (empty ? '<div class="aib-empty">这门课还没记过要带的东西、作业或进度。</div>' : '') +
      '<div class="aib-actions"><button class="btn btn-sm" data-open-course="' + esc(c.id) + '">打开这门课</button></div></div>';
  }
  function infoSummary(c) {
    const parts = [];
    if (c.materials) parts.push('要带 ' + c.materials);
    if (c.homework) parts.push('作业 ' + c.homework);
    if (c.progress) parts.push('进度 ' + c.progress);
    if (c.note) parts.push('备注 ' + c.note);
    return c.name + '：' + (parts.length ? parts.join('，') : '暂时没记东西');
  }

  // ============ 截图导入 ============
  async function importScreenshot(file) {
    if (!aiEnabled()) {
      openModal({
        title: '暂时无法识别截图',
        body: 'AI 接口还没配好，截图识别用不了。<br><br>可以直接用表单一条条录，也就十几门课的事。',
        buttons: [{ label: '去手动录入', primary: true, onClick: () => { closeModal(); switchPage('courses'); openCourseForm(); } }, { label: '关闭' }]
      });
      return;
    }
    toast('正在识别截图…');
    const dataUrl = await new Promise((res, rej) => {
      const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file);
    });
    const sys = '你是大学班级课表截图识别助手。把图片中每个格子的课程逐条识别为 JSON，只输出 JSON。' +
      '格式：{"courses":[{"name":"课程名","teacher":"教师","weekday":"周一",' +
      '"period_start":1,"period_end":2,"location":"二教110",' +
      '"start_week":1,"end_week":16,"parity":"all|odd|even","note":""}]}。' +
      '课表按连堂大节排课，一格常见 1-2、3-4、5-6、7-8 节，晚上有 9、10、11 单节；' +
      'period_start / period_end 用小节编号 1-11，连堂写 1 和 2，单节两个数字相同。' +
      '括号里的周次如「1-16」「1-15单」「2-16双」「9-15单」「6-8双」「10」分别解析为 ' +
      'start_week/end_week 与 parity(odd=单, even=双, all=每周)；仅「10」表示起止周都为 10。' +
      '同一格若按单双周排了多门课，必须分别输出多条记录，不要合并。看不清的字段留空字符串，不要编造。';
    let parsed;
    try {
      parsed = normalizeCourses(looseJson(await chat(sys, '请识别这张班级课表截图，输出结构化 JSON。', { image: dataUrl })));
    } catch (e) {
      try {
        parsed = normalizeCourses(looseJson(await chat(sys, '上一次输出格式不合格，请严格按 JSON 重新输出课表。', { image: dataUrl })));
      } catch (e2) {
        openModal({
          title: '识别失败',
          body: '接口调用失败：' + esc(netErrorText(e2)) + '<br><br>可以直接用表单录入。',
          buttons: [{ label: '去手动录入', primary: true, onClick: () => { closeModal(); switchPage('courses'); openCourseForm(); } }, { label: '关闭' }]
        });
        return;
      }
    }
    if (!parsed.courses.length) {
      openModal({ title: '没识别到课程', body: '模型没返回有效课程，改用手动录入更快。', buttons: [{ label: '关闭' }] });
      return;
    }
    showCalibrate(parsed);
  }
  function showCalibrate(parsed) {
    const rows = parsed.courses.map((c, i) =>
      '<tr data-i="' + i + '">' +
      '<td><input class="cal" data-k="name" value="' + esc(c.name) + '"></td>' +
      '<td><select class="cal" data-k="weekday">' + WEEK_NAMES.slice(1).map((w, j) =>
        '<option value="' + (j + 1) + '"' + (j + 1 === c.weekday ? ' selected' : '') + '>' + w + '</option>').join('') + '</select></td>' +
      '<td><input class="cal" data-k="periods" value="' + esc(c.periodStart + '-' + c.periodEnd) + '"></td>' +
      '<td><input class="cal" data-k="location" value="' + esc(c.location) + '"></td>' +
      '<td><input class="cal" data-k="teacher" value="' + esc(c.teacher) + '"></td>' +
      '<td>' + esc(weekLabel(c)) + '</td></tr>').join('');
    const body = '<p>识别到 ' + parsed.courses.length + ' 条课程' +
      (parsed.errors.length ? '，' + parsed.errors.length + ' 条格式异常已跳过' : '') +
      '。核对一下再确认。</p>' +
      '<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:12.5px">' +
      '<thead><tr>' + ['课程名', '星期', '节次', '地点', '教师', '周次'].map(x =>
        '<th style="text-align:left;padding:6px;border-bottom:1px solid var(--line)">' + x + '</th>').join('') +
      '</tr></thead><tbody id="calBody">' + rows + '</tbody></table></div>';
    openModal({
      title: '确认导入', body, wide: true,
      buttons: [{ label: '取消' }, {
        label: '确认导入', primary: true, onClick: () => {
          parsed.courses.forEach((c, i) => {
            const tr = document.querySelector('#calBody tr[data-i="' + i + '"]'); if (!tr) return;
            tr.querySelectorAll('.cal').forEach(el => {
              const k = el.dataset.k, v = el.value.trim();
              if (k === 'weekday') c.weekday = Number(v);
              else if (k === 'periods') {
                const ps = asPeriods(v);
                if (ps.length) { c.periodStart = ps[0]; c.periodEnd = ps[ps.length - 1]; }
              } else c[k] = v;
            });
          });
          data.courses.push(...parsed.courses.filter(c => c.name));
          saveData(); closeModal(); refreshAll(); switchPage('courses');
          toast('已导入 ' + parsed.courses.filter(c => c.name).length + ' 门课');
        }
      }]
    });
    document.querySelectorAll('#calBody input, #calBody select').forEach(el => {
      el.style.border = '1px solid var(--line-2)'; el.style.borderRadius = '6px';
      el.style.padding = '4px 6px'; el.style.fontSize = '12.5px'; el.style.width = '100%';
    });
  }

  // ============ 导出 ============
  function download(name, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function icsEsc(t) { return String(t || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
  function icsUtc(ds, hhmm) {
    const d = parseDate(ds), mins = minutesOf(hhmm);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(mins / 60), mins % 60)
      .toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  }
  function exportIcs() {
    const start = parseDate(data.settings.semesterStart), weeks = Number(data.settings.maxWeeks) || 16;
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SmartTimetable//CN',
      'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:我的课表'];
    let n = 0;
    for (let i = 0; i < weeks * 7; i++) {
      const d = addDays(start, i), ds = fmtDate(d);
      coursesOn(d).forEach(e => {
        n++; const c = e.course;
        L.push('BEGIN:VEVENT', 'UID:' + c.id + '-' + ds + '-' + e.periodStart + '@timetable',
          'DTSTAMP:' + stamp, 'DTSTART:' + icsUtc(ds, e.start), 'DTEND:' + icsUtc(ds, e.end),
          'SUMMARY:' + icsEsc(c.name), 'LOCATION:' + icsEsc(c.location || ''),
          'DESCRIPTION:' + icsEsc('教师：' + (c.teacher || '') + '\n周次：第' + e.week + '周（' + weekLabel(c) + '）' +
            '\n节次：' + slotLabel(c) + (extraText(c) ? '\n' + extraText(c) : '')), 'END:VEVENT');
      });
    }
    L.push('END:VCALENDAR');
    download('我的课表.ics', L.join('\r\n') + '\r\n', 'text/calendar;charset=utf-8');
    toast('已导出日历，共 ' + n + ' 节课');
  }
  function exportPng() {
    const cellW = 164, timeW = 96, rowH = 76, headH = 46;
    const W = timeW + cellW * 7;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = headH + SLOTS.length * rowH;
    const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = '#18211e';
    g.font = '15px "Microsoft YaHei", sans-serif';
    g.fillText('节次', 12, 28);
    for (let i = 0; i < 7; i++) g.fillText(WEEK_NAMES[i + 1], timeW + i * cellW + 10, 28);
    g.strokeStyle = '#e5e9e6'; g.beginPath(); g.moveTo(0, headH - 2); g.lineTo(W, headH - 2); g.stroke();
    const mon = mondayOf(today());
    SLOTS.forEach(([s, e], si) => {
      const y = headH + si * rowH, b0 = periodBounds(s), b1 = periodBounds(e);
      g.fillStyle = '#4e5a55'; g.font = '13px "Microsoft YaHei", sans-serif';
      g.fillText(s === e ? '第' + s + '节' : '第' + s + '-' + e + '节', 10, y + 26);
      g.fillStyle = '#8b9691'; g.font = '11px "Microsoft YaHei", sans-serif';
      g.fillText(b0[0] + '-' + b1[1], 10, y + 46);
      g.strokeStyle = '#eef1ef'; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
      for (let wd = 1; wd <= 7; wd++) {
        const x = timeW + (wd - 1) * cellW;
        g.strokeStyle = '#f1f4f2'; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + rowH); g.stroke();
        const list = candidates(addDays(mon, wd - 1), s, e).filter(o => o.active && !o.stopped).slice(0, 2);
        list.forEach((o, k) => {
          const c = o.course, cy = y + 18 + k * 30;
          g.fillStyle = '#18211e'; g.font = '13px "Microsoft YaHei", sans-serif';
          g.fillText(c.name.slice(0, 11), x + 6, cy);
          g.fillStyle = '#4e5a55'; g.font = '11px "Microsoft YaHei", sans-serif';
          g.fillText((c.location || '').slice(0, 14) + ' ' + weekLabel(c), x + 6, cy + 14);
        });
      }
    });
    const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = '我的课表.png';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    toast('课表图片已导出');
  }

  // ============ 提醒 ============
  const notified = new Set();
  let notifiedDay = '';
  function reminderTick() {
    const now = new Date(), ds = fmtDate(now);
    if (ds !== notifiedDay) { notifiedDay = ds; notified.clear(); }
    const lead = Number(data.settings.leadMinutes) || 15;
    coursesOn(today()).forEach(e => {
      const mins = minutesOf(e.start) - (now.getHours() * 60 + now.getMinutes());
      const key = ds + '-' + e.course.id + '-' + e.periodStart;
      if (mins > 0 && mins <= lead && !notified.has(key)) {
        notified.add(key);
        const msg = e.course.name + ' ' + slotLabel(e.course) + ' ' + e.start + ' @' + placeOf(e.course);
        toast('上课提醒：' + msg);
        try {
          if (window.Notification && Notification.permission === 'granted') new Notification('上课提醒', { body: msg });
        } catch (err) { /* 通知不可用不影响主流程 */ }
      }
    });
  }

  // ============ 页面切换 / 刷新 ============
  function switchPage(name) {
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.page === name));
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + name));
    if (name === 'settings') renderSettings();
    if (name === 'courses') { renderCourses(); renderExceptions(); }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function refreshAll() {
    renderTop(); renderNextBar(); renderView(); renderCourses(); renderExceptions(); updateAIState();
  }

  // ============ 使用指南 ============
  function openGuide() {
    openModal({
      title: '怎么用',
      body:
        '<h4>1　看课表</h4>' +
        '<p>打开就是本周：七列一周、七行连堂大节，一眼看整周。左上切「今日」只看当天，用 ‹ › 翻周或翻天。</p>' +
        '<p><b>直接在课表上改</b>：鼠标移到空格，点右上角的 <b>+</b> 就能在那一格加课；点已有的课程色块，可以改时间、只停这一节，或者删掉整门课。</p>' +
        '<p>一格里有几门课，是它们按单双周轮流上；颜色深的是这周要上的，变浅的是这周不上。</p>' +
        '<h4>2　换成自己的课</h4>' +
        '<p>「课程」页 → 新增课程。填课程名、星期、第几节到第几节、地点、周次。连堂填不同的节次（如 1 和 2），单节填相同的数字。</p>' +
        '<p>也可以「截图导入」，让 AI 认一遍课表，核对后再入库。</p>' +
        '<p>每门课除了备注，还有<b>要带的东西 / 当前进度 / 作业</b>三栏，点课程就能改。让 AI 记的东西也写在这儿，记完会告诉你写进哪一栏。</p>' +
        '<h4>3　放假和调课</h4>' +
        '<p>同一页下面的「假期与调课」点「登记」：整天放假选停课；调休补课选「补课」再选按周几的课表上。只想停某一节，直接在课表上点那节课。</p>' +
        '<h4>4　对上你的学期</h4>' +
        '<p>「设置 → 学期」里把<b>第一周周一</b>改成开学那周的周一，再核对一遍总周数和作息时间。这三项填错，周次、单双周和上课时间都会算偏。</p>' +
        '<h4>5　AI 和你的数据</h4>' +
        '<ul><li>「AI 助手」默认服务已经配好，打开就能聊：「明天下午有啥课」「给英语记上要带三本书」。想换服务商就在设置里切「自定义」，可以存多套。</li>' +
        '<li>课表存在当前这台电脑的浏览器里，<b>刷新、关机都不会丢</b>。只有清浏览器数据或换设备时，才需要去「设置 → 数据」导出备份再导入。</li></ul>',
      buttons: [{ label: '知道了', primary: true }]
    });
  }

  // ============ 事件绑定 ============
  function bind() {
    document.querySelectorAll('.tab').forEach(b => b.onclick = () => switchPage(b.dataset.page));

    document.querySelectorAll('#segView button').forEach(b => b.onclick = () => {
      viewMode = b.dataset.view; renderView();
    });
    $('btnPrev').onclick = () => {
      viewDate = viewMode === 'week' ? addDays(viewDate, -7) : addDays(viewDate, -1);
      renderView();
    };
    $('btnNext').onclick = () => {
      viewDate = viewMode === 'week' ? addDays(viewDate, 7) : addDays(viewDate, 1);
      renderView();
    };
    $('btnToday').onclick = () => { viewDate = today(); renderView(); };
    $('btnExportIcs').onclick = exportIcs;
    $('btnExportPng').onclick = exportPng;
    $('btnNextDetail').onclick = showNextDetail;

    $('btnAddCourse').onclick = () => openCourseForm();
    $('btnLoadSample').onclick = () => {
      REAL_SAMPLE.forEach(r => data.courses.push(makeCourse(r)));
      saveData(); refreshAll(); toast('已载入 ' + REAL_SAMPLE.length + ' 门示例课');
    };
    $('btnClearAll').onclick = () => openModal({
      title: '清空全部课程',
      body: '会清空所有课程和调课停课记录，不能撤销。建议先到「设置」导出备份。',
      buttons: [{ label: '取消' }, {
        label: '确认清空', primary: true, onClick: () => {
          data.courses = []; data.exceptions = []; saveData(); closeModal(); refreshAll(); toast('已清空');
        }
      }]
    });
    $('btnImportShot').onclick = () => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = () => { if (inp.files[0]) importScreenshot(inp.files[0]); };
      inp.click();
    };

    $('btnAddExc').onclick = openExcForm;
    $('btnSavePeriods').onclick = () => {
      readPeriods(); saveData(); renderPeriods(); renderView();
      toast('作息已保存');
    };
    $('periodTable').addEventListener('input', (e) => {
      const el = e.target;
      if (!el || el.tagName !== 'INPUT') return;
      const digits = el.value.replace(/[^\d]/g, '').slice(0, 4);
      el.value = digits.length >= 3 ? digits.slice(0, 2) + ':' + digits.slice(2) : digits;
    });

    $('settingsForm').onsubmit = (ev) => {
      ev.preventDefault();
      Object.assign(data.settings, {
        semesterStart: $('sSemester').value,
        leadMinutes: Number($('sLead').value) || 15,
        maxWeeks: Number($('sWeeks').value) || 16
      });
      readPeriods();
      saveData(); renderSettings(); renderView(); toast('设置已保存');
    };

    // ---- AI 设置：全部自动保存 ----
    let aiSaveTimer = null;
    const queueAISave = () => {
      clearTimeout(aiSaveTimer);
      aiSaveTimer = setTimeout(() => { pullAISettings(); saveData(); updateAIState(); }, 260);
      closeDiag();   // 配置动过了，旧检测结果就不再作数
    };
    document.querySelectorAll('#aiModeSeg button').forEach(b => b.onclick = () => {
      const wantBuiltin = b.dataset.mode === 'builtin';
      if ((data.settings.useBuiltin !== false) === wantBuiltin) return;
      pullAISettings();
      closeDiag();
      data.settings.useBuiltin = wantBuiltin;
      if (!wantBuiltin && !data.settings.customs.length) {
        data.settings.customs.push({ id: uid(), name: '我的接口', base: '', key: '', model: '' });
        data.settings.activeCustom = data.settings.customs[0].id;
      }
      saveData(); paintAIMode(); updateAIState();
    });
    $('customSelect').onchange = () => {
      pullAISettings();
      closeDiag();
      data.settings.activeCustom = $('customSelect').value;
      saveData(); paintAIMode(); updateAIState();
    };
    $('btnCustomAdd').onclick = () => {
      pullAISettings();
      const n = data.settings.customs.length + 1;
      const p = { id: uid(), name: '接口 ' + n, base: '', key: '', model: '' };
      data.settings.customs.push(p);
      data.settings.activeCustom = p.id;
      saveData(); paintAIMode(); updateAIState();
      const el = $('cName'); if (el) { el.focus(); el.select(); }
    };
    $('btnCustomDel').onclick = () => {
      const list = data.settings.customs;
      if (list.length <= 1) { toast('至少留一个自定义接口'); return; }
      const p = activeCustom();
      openModal({
        title: '删除接口',
        body: '删掉「' + esc(p ? p.name : '') + '」？地址和密钥会一起删，别的接口不受影响。',
        buttons: [{ label: '取消' }, {
          label: '删除', primary: true, onClick: () => {
            data.settings.customs = list.filter(c => c.id !== (p && p.id));
            data.settings.activeCustom = data.settings.customs[0].id;
            saveData(); closeModal(); paintAIMode(); updateAIState(); toast('已删除');
          }
        }]
      });
    };
    ['cName', 'cBase', 'cKey', 'sModel', 'sVisionModel'].forEach(id => {
      const el = $(id); if (el) el.oninput = queueAISave;
    });
    $('sAiContext').onchange = () => {
      data.settings.aiContext = Number($('sAiContext').value);
      saveData(); updateAIState();
      toast('上下文：' + ($('sAiContext').value === '0' ? '不带历史' : '最近 ' + $('sAiContext').value + ' 条'));
    };
    $('btnFetchModels').onclick = fetchModels;
    $('btnTestAI2').onclick = () => runDiagInline();
    $('btnTestAI').onclick = () => runDiagModal();
    $('btnClearChat').onclick = () => {
      openModal({
        title: '清空对话',
        body: '把聊天记录清掉，课程和设置都不动。',
        buttons: [{ label: '取消' }, {
          label: '清空', primary: true, onClick: () => {
            aiHistory = []; aiFocusId = null; aiCards = {}; aiLastWrites = [];
            $('aiLog').innerHTML = '';
            closeModal();
            logAI('', '重新开始。想问什么直接说，动数据前会先给你确认卡。', '使用提示');
          }
        }]
      });
    };
    const searchEl = $('courseSearch');
    if (searchEl) searchEl.oninput = () => { courseQuery = searchEl.value; renderCourses(); };
    $('brandHome').onclick = () => switchPage('today');

    $('btnExportJson').onclick = () => {
      download('课表备份.json', JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
      toast('已导出备份');
    };
    $('btnImportJson').onclick = () => $('jsonFile').click();
    $('jsonFile').onchange = () => {
      const f = $('jsonFile').files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const d = JSON.parse(r.result);
          if (!d || !Array.isArray(d.courses)) throw new Error('文件格式不对');
          const base = defaultData();
          const st = Object.assign(base.settings, d.settings || {});
          if (st.periodTimes && !Array.isArray(st.periodTimes)) st.periodTimes = REAL_PERIODS.map(x => x.slice());
          if (!Array.isArray(st.customs)) st.customs = [];
          st.customs = st.customs.filter(c => c && typeof c === 'object').map(c => ({
            id: c.id || uid(), name: String(c.name || '未命名接口'),
            base: String(c.base || ''), key: String(c.key || ''), model: String(c.model || '')
          }));
          if (!st.activeCustom || !st.customs.some(c => c.id === st.activeCustom)) {
            st.activeCustom = st.customs[0] ? st.customs[0].id : '';
          }
          if (st.useBuiltin === undefined) st.useBuiltin = true;
          data = {
            version: DATA_VERSION, meta: {},
            settings: st,
            courses: d.courses.map(normalizeCourse),
            exceptions: Array.isArray(d.exceptions) ? d.exceptions : []
          };
          saveData(); refreshAll(); renderSettings(); toast('已导入备份');
        } catch (e) { toast('导入失败：' + e.message); }
        $('jsonFile').value = '';
      };
      r.readAsText(f, 'utf-8');
    };

    $('btnGuide').onclick = openGuide;
    // 右上角「已存本地」点一下，告诉你存了多少、存在哪
    const chip = $('saveChip');
    if (chip) {
      chip.onclick = () => {
        const on = aiEnabled() ? '，AI 用默认服务' : '，AI 未连';
        toast('已存本机浏览器 · ' + storeSizeText() + ' · ' + data.courses.length + ' 门课' + on);
      };
    }

    const examples = [
      ['明天下午有啥课', 'ask'], ['这周哪几天能睡懒觉', 'ask'],
      ['课前提醒改成30分钟', 'ask'], ['给英语记上要带三本书', 'write'], ['周三停课', 'write']
    ];
    $('aiExamples').innerHTML = examples.map(x =>
      '<button class="chip' + (x[1] === 'write' ? ' write' : '') + '" data-ex="' + esc(x[0]) + '" data-mode="' + x[1] + '">' +
      '<b>' + (x[1] === 'write' ? '改' : '问') + '</b>' + esc(x[0]) + '</button>').join('');
    $('aiExamples').querySelectorAll('.chip').forEach(b => b.onclick = () => {
      $('aiInput').value = b.dataset.ex;
      if (b.dataset.mode === 'write') $('btnWrite').click(); else $('btnAsk').click();
    });

    const HELP_TEXT = '我能帮你：查课表、记课程信息（要带什么、作业、进度）、改提醒和作息、停课补课、增删改课程，也能随便聊两句。\n' +
      '比如「明天下午有啥课」「给大学英语记上要带教材」「课前提醒改成30分钟」「周三停课」。\n' +
      '要动数据我会先给你一张确认卡，点了才写；写完告诉你写进哪里、去哪儿看。';
    const NO_AI_HINT = '\n\n现在是离线模式，只能按规则办上面这些事。想自由对话，去「设置 → AI 助手」选个模型。';

    function looksLikeSchedule(text) {
      return /课|节|点|时间|周[一二三四五六日天1-7]|星期|礼拜|今天|明天|后天|本周|这周|下周|上午|下午|晚上|上到|停课|补课/.test(text);
    }
    function remember(role, content) {
      if (!content) return;
      aiHistory.push({ role: role, content: String(content).slice(0, 400) });
      if (aiHistory.length > 12) aiHistory = aiHistory.slice(-12);
    }
    function logUser(text) {
      const box = $('aiLog');
      const d = document.createElement('div'); d.className = 'log-block';
      d.innerHTML = '<div class="log-q">' + esc(text) + '</div>';
      box.appendChild(d); box.scrollTop = box.scrollHeight;
    }
    function logBot(html, tag, bare) {
      const box = $('aiLog');
      const d = document.createElement('div'); d.className = 'log-block';
      d.innerHTML = '<div class="log-tag">' + esc(tag || 'AI') + '</div>' +
        '<div class="log-a' + (bare ? ' bare' : '') + '">' + html + '</div>';
      box.appendChild(d); box.scrollTop = box.scrollHeight;
      return d;
    }
    // 卡片里的按钮：确认 / 取消
    function wireCards(root) {
      const box = root || $('aiLog');
      box.querySelectorAll('[data-ai-ok]').forEach(b => b.onclick = () => {
        const id = b.dataset.aiOk, list = aiCards[id];
        if (!list) return;
        const res = applyActions(list);
        delete aiCards[id];
        const ok = res.filter(r => r.ok);
        // 记下来，后面问「记哪了」能答上来
        ok.forEach(r => aiLastWrites.push({
          courseId: r.courseId || null, courseName: r.courseName || '',
          field: r.field || 'exception', value: r.kind === 'exception' ? r.text : r.value,
          date: r.date || '', kind: r.kind || ''
        }));        aiLastWrites = aiLastWrites.slice(-8);
        const first = ok.find(r => r.courseId);
        if (first) aiFocusId = first.courseId;
        const card = box.querySelector('[data-card="' + id + '"]');
        if (card) {
          card.classList.add('done');
          const st = card.querySelector('.aib-head span'); if (st) st.textContent = ok.length ? '已写入' : '没写成';
          const ac = card.querySelector('.aib-actions'); if (ac) ac.outerHTML = writeResultHTML(res);
        }
        const text = ok.length ? ok.map(r => r.text).join('；') : res.map(r => r.text).join('；');
        remember('assistant', text);
        toast(ok.length ? text.split('；')[0] : '没写进去');
      });
      box.querySelectorAll('[data-ai-no]').forEach(b => b.onclick = () => {
        const id = b.dataset.aiNo;
        const card = box.querySelector('[data-card="' + id + '"]');
        if (card) {
          card.classList.add('canceled');
          const st = card.querySelector('.aib-head span'); if (st) st.textContent = '已取消';
          const ac = card.querySelector('.aib-actions'); if (ac) ac.innerHTML = '';
        }
        delete aiCards[id];
      });
    }
    function say(text, tag) { logBot(esc(text), tag); remember('assistant', text); }
    function sayAction(text, label, attr, tag) {
      const d = logBot(esc(text) + '<div class="log-actions"><button class="btn btn-sm" ' + attr + '>' + esc(label) + '</button></div>', tag || '降级');
      remember('assistant', text);
      return d;
    }
    function showCard(html, tag) { const d = logBot(html, tag, true); wireCards(d); }

    // ============ 对话出口：先说人话，需要时再动手 ============
    const ASK_WHERE = /记(到)?哪|写(到)?哪|存(到)?哪|在哪看|在哪查|记了什么|记了啥|有什么信息/;
    const CHANGE_WORD = /改|调|设|换|提前|延后|增加|减少|删|去掉|加上|停课|补课|记上|记到|记下|更新/;
    // 模型常说的「记上了 / 写上去了 / 弄好了」都要算作「声称已办」，否则会漏抓、出现嘴上改完实际没动
    const CLAIM_DONE = /已(经)?(把|帮|给你)?[^。！？]{0,16}(改|设|调|更新|记|写|加|删|换|弄|搞)[^。！？]{0,3}(好|成|为|了|上|进|完)|改好了|设置好了|记好了|加上了|删掉了|搞定了|办好了|弄好了|更新了|存好了|(记|加|写|存|改|设|调|更新)(上|进)(了|去)?/;
    // 「确认一下，点了我就改」这种话，本身就意味着应该给卡片
    const ASKS_CONFIRM = /(确认一下|点(一下|下面|卡片)|点了(我)?就|点下面的确认)/;

    // 等模型时给个会走秒的气泡，别让人对着空白以为崩了
    function thinking() {
      const d = logBot('<span class="ai-think">正在想<i></i><i></i><i></i></span>', 'AI');
      const box = d.querySelector('.log-a');
      const t0 = Date.now();
      const iv = setInterval(() => {
        const s = Math.round((Date.now() - t0) / 1000);
        box.innerHTML = s >= 8
          ? '<span class="ai-think slow">模型有点慢，还在等（' + s + ' 秒）…</span>'
          : '<span class="ai-think">正在想<i></i><i></i><i></i></span>';
      }, 1000);
      return { done() { clearInterval(iv); if (d.parentNode) d.parentNode.removeChild(d); } };
    }

    // 等的时候把「停止」露出来，别让人干等
    function setBusy(on) {
      if ($('btnStop')) $('btnStop').hidden = !on;
      if ($('btnAsk')) $('btnAsk').disabled = on;
      if ($('btnWrite')) $('btnWrite').disabled = on;
      if ($('aiInput')) $('aiInput').disabled = on;
      if (on) $('aiLog').scrollTop = $('aiLog').scrollHeight;
    }
    function stopThinking() {
      if (aiCtl) { try { aiCtl.abort(); } catch (e) { } }
      aiCtl = null;
      setBusy(false);
      if ($('aiInput')) $('aiInput').focus();
    }

    // 模型说「给张卡片」时才摆卡片，它不想摆就只说话
    function renderShow(s) {
      const kind = String(s.kind || s.type || '').toLowerCase();
      if (kind === 'course') {
        const c = resolveCourse(s.course);
        if (!c) return false;
        aiFocusId = c.id;
        showCard(infoCard(c), 'AI');
        return true;
      }
      if (kind === 'day') {
        // 没给日期就别猜，猜错了比不显示更糟
        if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date || '')) return false;
        const cond = normCond({ scope: 'day', date: s.date, period_range: s.period_range });
        const list = entriesOf(cond);
        if (list.length === 1) aiFocusId = list[0].course.id;
        showCard(queryCard(cond), 'AI');
        return true;
      }
      if (kind === 'week') {
        const cond = normCond({ scope: 'week', date: s.date, period_range: s.period_range });
        const list = entriesOf(cond);
        if (list.length === 1) aiFocusId = list[0].course.id;
        showCard(queryCard(cond), 'AI');
        return true;
      }
      return false;
    }

    // 不接模型（或模型挂了）时的本地路径：能办就办，办不了就直说
    function localReply(text, quiet) {
      if (ASK_WHERE.test(text)) {
        const n = nextCourse(new Date());
        const c = aiFocusCourse() || (n ? n.course : null);
        if (c) { aiFocusId = c.id; showCard(infoCard(c), '本地规则'); remember('assistant', infoSummary(c)); return; }
      }
      const act = /[吗呢?？]\s*$/.test(text) ? [] : parseWriteLocal(text);
      if (act && act.length) {
        showCard(writeCard(act), '本地规则');
        remember('assistant', '准备写入：' + act.map(a => (a.courseName || a.date) + ' ' + (ACTION_LABEL[a.action] || a.kind)).join('；'));
        return;
      }
      if (looksLikeSchedule(text)) {
        const cond = parseQueryLocal(text);
        const c = findCourse(text); if (c) cond.course = c.name;
        const list = entriesOf(cond);
        if (list.length === 1) aiFocusId = list[0].course.id;
        showCard(queryCard(cond), '本地规则');
        remember('assistant', answerQuery(cond));
        return;
      }
      if (!quiet) say(HELP_TEXT + (aiEnabled() ? '' : NO_AI_HINT), aiEnabled() ? '说明' : '本地规则');
    }

    async function reply(text) {
      if (aiEnabled()) {
        const t = thinking();
        aiCtl = new AbortController();
        let o = null;
        try {
          o = await llmTurn(text, aiCtl.signal);
        } catch (e) {
          t.done();
          if (e && e.byUser) { say('已停止，这次不算', '你'); return; }
          const why = netErrorText(e);
          const hint = /超时/.test(why)
            ? '。可能是网络波动，稍等再发一次'
            : (/HTTP 4\d\d/.test(why) ? '。多半是密钥或模型名不对，去「设置」跑一次测试连接就看出来了' : '');
          sayAction('这次没连上模型：' + why + hint + '。我先按规则帮你，想接着聊就再发一遍。', '去设置看看', 'data-goto-settings="1"');
          localReply(text, true);
          return;
        } finally {
          t.done();
          aiCtl = null;
          setBusy(false);
        }
        if (!o) { say('模型这次回了个空的，再说一遍？', 'AI'); return; }
        if (o.focus) { const f = resolveCourse(o.focus); if (f) aiFocusId = f.id; }

        const acts = o.actions || [];
        let lied = false;
        // 嘴上说「改好了」却没给动作 —— 再抽一次；还抽不出来就明说没动，不许骗人
        if (!acts.length && o.reply && CHANGE_WORD.test(text) &&
          (CLAIM_DONE.test(o.reply) || ASKS_CONFIRM.test(o.reply))) {
          try {
            aiCtl = new AbortController();
            const again = await llmWrite(text, aiCtl.signal);
            if (again.length) acts.push.apply(acts, again);
          } catch (e2) { } finally { aiCtl = null; setBusy(false); }
          if (!acts.length) lied = true;
        }

        let shown = false;
        if (o.reply) {
          let rp = o.reply;
          if (acts.length) rp += '\n\n（还没生效，点下面的确认才写进去）';
          if (lied) rp += '\n\n（顺便说明：这句我只应了一声，数据没动。要真改，把值和对象说清楚，比如「课前提醒改成 30 分钟」。）';
          say(rp, 'AI');
          shown = true;
        }
        if (acts.length) {
          showCard(writeCard(acts), 'AI');
          remember('assistant', '准备写入：' + acts.map(a => actionRowLabel(a) + ' ' + actionValue(a)).join('；'));
          shown = true;
        }
        // 有待确认的写入时不再摆课程信息卡，否则卡上还是旧内容，跟确认后的结果打架
        if (o.show && !acts.length && renderShow(o.show)) shown = true;
        if (!shown) say('我这边没接住这句，再说一遍？', 'AI');
        return;
      }
      localReply(text, false);
    }

    async function submit(force) {
      if (aiCtl) return;                        // 上一个还在跑，别叠着发
      const text = $('aiInput').value.trim(); if (!text) return;
      $('aiInput').value = '';
      logUser(text);
      remember('user', text);
      const named = findCourse(text);
      if (named) aiFocusId = named.id;
      if (force === 'write') {
        let list = [], tag = '本地规则';
        if (aiEnabled()) {
          setBusy(true); aiCtl = new AbortController();
          try { list = await llmWrite(text, aiCtl.signal); if (list.length) tag = 'AI'; }
          catch (e) {
            if (e && e.byUser) { say('已停止，这次不算', '你'); return; }
            say('AI 解析失败（' + netErrorText(e) + '），改用本地规则。', '降级');
          }
          finally { aiCtl = null; setBusy(false); }
        }
        if (!list.length) list = parseWriteLocal(text);
        if (list.length) { showCard(writeCard(list), tag); return; }
        say('没读懂要记什么。可以说「给这门课记上要带三本教材」或「周四停课」。', 'AI');
        return;
      }
      setBusy(aiEnabled());
      try { await reply(text); } finally { setBusy(false); }
    }
    $('btnAsk').onclick = () => submit();
    $('aiInput').onkeydown = (e) => { if (e.key === 'Enter') $('btnAsk').click(); };
    $('btnWrite').onclick = () => submit('write');
    $('btnStop').onclick = () => stopThinking();

    document.addEventListener('click', (e) => {
      const oc = e.target.closest('[data-open-course]');
      if (oc) { openCourseForm(oc.dataset.openCourse); return; }
      const gt = e.target.closest('[data-goto-timetable]');
      if (gt) { switchPage('today'); viewMode = 'week'; viewDate = today(); renderView(); return; }
      if (e.target.closest('[data-goto-settings]')) { switchPage('settings'); return; }
      const chip = e.target.closest('[data-chip]');
      if (chip) {
        const p = chip.dataset.chip.split('|');
        openChipDetail(p[0], p[1]);
        return;
      }
      const addBtn = e.target.closest('[data-add]');
      const cell = e.target.closest('[data-cell]');
      const slot = addBtn || cell;
      if (slot) {
        const p = (slot.dataset.add || slot.dataset.cell).split('|');
        openCourseForm(null, {
          weekday: isoWeekday(parseDate(p[0])), periodStart: Number(p[1]), periodEnd: Number(p[2])
        });
        return;
      }
      const b = e.target.closest('[data-action]'); if (!b) return;
      const a = b.dataset.action;
      if (a === 'sample') {
        REAL_SAMPLE.forEach(r => data.courses.push(makeCourse(r)));
        saveData(); refreshAll(); toast('已载入示例课表');
      } else if (a === 'addcourse') { switchPage('courses'); openCourseForm(); }
      else if (a === 'addexc') { openExcForm(); }
      else if (a === 'clearsearch') { courseQuery = ''; const se = $('courseSearch'); if (se) se.value = ''; renderCourses(); }
      else if (a === 'week') { viewMode = 'week'; viewDate = today(); renderView(); }
    });

    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'T' || e.key === 't')) { e.preventDefault(); showNextDetail(); }
      if (e.key === 'Escape') closeModal();
    });
  }

  // ============ 诊断入口 ============
  // 设置页上的改动是自动保存的，这里只把还没落盘的输入读回来
  function saveAIBeforeDiag() {
    pullAISettings(); saveData();
  }
  // 检测结果可以再点一次收起；关闭后正在跑的检测也不再往里写
  let diagToken = 0;
  function closeDiag() {
    diagToken++;
    const box = $('aiDiag'), btn = $('btnTestAI2');
    if (box) { box.innerHTML = ''; box.dataset.open = ''; }
    if (btn) { btn.textContent = '测试连接'; btn.setAttribute('aria-expanded', 'false'); }
  }
  function runDiagInline() {
    const box = $('aiDiag'), btn = $('btnTestAI2');
    if (box.dataset.open === '1') { closeDiag(); return; }
    const token = ++diagToken;
    box.dataset.open = '1';
    if (btn) { btn.textContent = '收起检测'; btn.setAttribute('aria-expanded', 'true'); }
    saveAIBeforeDiag(); updateAIState();
    box.innerHTML = '<div class="diag-item"><div class="mark">…</div><div><b>正在检测</b><span>先测网络，再测密钥和模型</span></div></div>';
    diagnose((html) => { if (token === diagToken) box.innerHTML = html; });
  }
  function runDiagModal() {
    if (!$('sModel')) return;
    saveAIBeforeDiag(); updateAIState();
    openModal({
      title: 'AI 连接检测', wide: true,
      body: '<div id="diagModal" class="diag"><div class="diag-item"><div class="mark">…</div><div><b>正在检测</b><span>先测网络，再测密钥和模型</span></div></div></div>',
      buttons: [{ label: '去设置页', onClick: () => { closeModal(); switchPage('settings'); } }, { label: '关闭', primary: true }]
    });
    diagnose((html) => { const box = $('diagModal'); if (box) box.innerHTML = html; });
  }

  function showNextDetail() {
    const n = nextCourse(new Date());
    if (!n) { openModal({ title: '下一节课', body: '近两周没有排课。', buttons: [{ label: '关闭' }] }); return; }
    const c = n.course;
    const rows = [
      ['课程', c.name],
      ['时间', cnDate(n.startDt) + ' ' + WEEK_NAMES[isoWeekday(n.startDt)] + ' ' + slotLabel(c) + ' ' + n.start + '-' + n.end],
      ['地点', placeOf(c)],
      ['教师', c.teacher || '未填写'],
      ['周次', weekLabel(c) + '周（这是第 ' + n.week + ' 周）']
    ];
    if (c.progress) rows.push(['进度', c.progress]);
    if (c.materials) rows.push(['要带', c.materials]);
    if (c.homework) rows.push(['作业', c.homework]);
    if (c.note) rows.push(['备注', c.note]);
    openModal({
      title: '下一节课',
      body: '<div style="display:grid;grid-template-columns:76px 1fr;gap:8px 14px">' +
        rows.map(r => '<div style="color:var(--ink-3);font-size:12.5px">' + r[0] + '</div><div style="font-weight:550">' + esc(r[1]) + '</div>').join('') + '</div>',
      buttons: [{ label: '关闭' }]
    });
  }

  // ============ 启动 ============
  bind();
  refreshAll();
  logAI('', '随口说就行，不用记命令：「明天下午有课吗」「给英语记上要带三本书」「课前提醒改 30 分钟」，或者聊点别的也行。\n' +
    '默认服务已经配好，直接问就行。要动数据我会先给你一张确认卡，点了才写；写完告诉你写进哪儿、去哪儿看。', '使用提示');
  reminderTick();
  setInterval(reminderTick, 20000);
  try {
    if (window.Notification && Notification.permission === 'default') Notification.requestPermission();
  } catch (e) { /* 忽略 */ }
})();
