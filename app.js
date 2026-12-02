/* 智能课表助手 · 网页版
   按真实大学班级课表建模：连堂大节、周次区间+单双周、同格多课、
   课程代码/教师/校区教学楼教室、课表表头信息、11 节双校区作息。
   本地核心层完全离线；AI 为可选增强层，失败自动降级。
   数据持久化：localStorage（无需后端，双击 index.html 即可运行）。 */
(function () {
  'use strict';

  // ============ 常量与默认数据 ============
  const STORAGE_KEY = 'smart_timetable_v1';
  const ONBOARD_KEY = 'smart_timetable_onboard_v2';
  const WEEK_NAMES = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const WEEK_CN = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 7, '天': 7 };
  const PARITY_CN = { all: '每周', odd: '单周', even: '双周' };
  const CAMPUSES = ['成都校区', '什邡校区'];

  // 真实作息：课表底部「各校区作息时间说明」共 11 节
  const REAL_PERIODS = [
    ['08:15', '09:00'], ['09:05', '09:50'], ['10:05', '10:50'], ['10:55', '11:40'],
    ['14:00', '14:45'], ['14:50', '15:35'], ['15:50', '16:35'], ['16:40', '17:25'],
    ['18:30', '19:15'], ['19:20', '20:05'], ['20:15', '21:00']
  ];
  // 连堂大节：课表一个格子对应一个区间
  const SLOTS = [[1, 2], [3, 4], [5, 6], [7, 8], [9, 9], [10, 10], [11, 11]];

  const DEFAULT_META = {
    className: '20254020604', major: '人工智能', term: '2026-2027学年第一学期',
    credit: '29.25', people: '40/33', campus: '成都校区'
  };

  const MODULES = [
    ['F1', '课表维护', '本地', '按真实课表字段增删改：课程代码、教师、连堂大节、周次区间+单双周、校区教学楼教室、类别；同一时段多门课分别录入'],
    ['F2', '截图智能导入', 'AI', '视觉模型识别截图 → JSON Schema 校验 → 人工校准 → 确认入库；不可用时降级为手动录入'],
    ['F3', '当日 / 本周汇总', '本地', '按系统日期与当前周次筛选，按连堂大节排序；本周网格同格并列多门课并标注本周生效'],
    ['F4', '定时提醒', '本地', '页面保持打开时，按提前量推送提示，同一节课只提醒一次'],
    ['F5', '热键速览', '本地', 'Ctrl+Shift+T 或按钮呼出「下一节课」卡片；浏览器网页无系统级全局热键'],
    ['F6', '自然语言问答', 'AI', 'AI 只解析意图，检索由本地确定性代码完成，回答回显查询条件'],
    ['F7', '自然语言写入', 'AI', '一句话追加进度、携带要求、作业或停课信息，写入前确认'],
    ['F8', '调课停课日管理', '本地', '维护例外日期，提醒与查询自动按例外表修正'],
    ['F9', '课表导出与分享', '本地', '导出 ICS 日历文件、课表 PNG 图片与数据 JSON 备份']
  ];

  // 内置示例：按用户提供的真实班级课表结构录入（成都校区主表，1-16 周）
  const REAL_SAMPLE = [
    ['数字图像处理及应用', 'E402197.03', '罗文骏', 1, 1, 2, '二教110', '理论', 1, 16, 'all', ''],
    ['数据库原理及应用', 'D402007.03', '廖嘉辉', 1, 3, 4, '西教A301', '理论', 1, 16, 'all', ''],
    ['体育III', 'A400407.49', '刘传平', 1, 5, 6, '体育场（蓝区）', '体育', 1, 16, 'all', ''],
    ['机器学习', 'E402038.01', '黄海涛', 1, 7, 8, '二教306', '理论', 1, 16, 'all', ''],
    ['大学英语III', 'A400203.44', '杨明', 2, 1, 2, '二教113', '理论', 1, 16, 'all', ''],
    ['操作系统', 'D402114.03', '夏钰红', 2, 3, 4, '二教311', '理论', 1, 16, 'all', ''],
    ['PBL项目实践3/7', 'G402020.03', '郑鑫', 2, 7, 8, '二教505', '实践', 1, 15, 'odd', ''],
    ['机器学习', 'E402038.01', '黄海涛', 2, 9, 9, '二教306', '理论', 1, 16, 'all', ''],
    ['概率统计', 'A400315.47', '孙娜', 3, 1, 2, '西教A303', '理论', 1, 16, 'all', ''],
    ['操作系统', 'D402114.03', '夏钰红', 3, 1, 2, '二教408', '理论', 2, 16, 'even', '同格按双周'],
    ['数字图像处理及应用', 'E402197.03', '罗文骏', 3, 1, 2, '西教B306', '理论', 1, 15, 'odd', '同格按单周'],
    ['操作系统', 'D402114.03', '夏钰红', 3, 3, 4, '二教408', '理论', 2, 16, 'even', ''],
    ['数字图像处理及应用', 'E402197.03', '罗文骏', 3, 3, 4, '西教B306', '理论', 1, 15, 'odd', ''],
    ['PBL项目实践3/7', 'G402020.03', '郑鑫', 3, 5, 6, '二教106', '实践', 1, 16, 'all', ''],
    ['马克思主义基本原理', 'A400118.52', '尹可佳', 3, 7, 8, '西教B401', '理论', 1, 16, 'all', ''],
    ['数据库原理及应用', 'D402007.03', '廖嘉辉', 3, 9, 9, '二教109', '理论', 2, 16, 'even', ''],
    ['社会主义发展史', 'I401005.22', '李晓蓝', 4, 1, 2, '西教B201', '理论', 1, 15, 'odd', ''],
    ['概率统计', 'A400315.47', '孙娜', 4, 1, 2, '西教A303', '理论', 2, 16, 'even', ''],
    ['马克思主义基本原理', 'A400118.52', '尹可佳', 4, 1, 2, '二教205', '理论', 9, 15, 'odd', ''],
    ['劳动Ⅱ', 'A400123.32', '罗在明', 4, 5, 6, '启航广场（飞机）', '实践', 10, 10, 'all', '仅第 10 周'],
    ['大学生创新创业基础', 'A400603.56', '黄红娇', 4, 7, 8, '东教A201', '理论', 7, 13, 'odd', ''],
    ['大学英语III', 'A080140.40', '杨刚', 5, 1, 2, '二教110', '理论', 1, 16, 'all', '拼接表痕迹'],
    ['大学英语III', 'A400203.44', '杨明', 5, 3, 4, '二教113', '理论', 1, 16, 'all', ''],
    ['形势与政策（三）', 'A400126.22', '冯国元', 5, 5, 6, '西教B301', '理论', 6, 8, 'even', '']
  ];
  const LEGACY_NAMES = new Set(['高等数学', '大学英语', 'Python 程序设计', '线性代数', '体育', '数据结构', '马克思主义基本原理']);

  // ============ 小工具 ============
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
  function slotLabel(c) { return c.periodStart === c.periodEnd ? '第' + c.periodStart + '节' : '第' + c.periodStart + '-' + c.periodEnd + '节'; }
  function weekLabel(c) {
    const suf = c.parity === 'odd' ? '单' : (c.parity === 'even' ? '双' : '');
    return (c.startWeek === c.endWeek ? String(c.startWeek) : c.startWeek + '-' + c.endWeek) + suf;
  }
  function locationFull(c) { return (c.location || '地点未填') + (c.campus ? '(' + c.campus + ')' : ''); }

  // ============ 数据层（v2） ============
  function defaultPeriods() {
    return { '成都校区': REAL_PERIODS.map(x => x.slice()), '什邡校区': REAL_PERIODS.map(x => x.slice()) };
  }
  function defaultData() {
    return {
      version: 2,
      meta: Object.assign({}, DEFAULT_META),
      settings: {
        semesterStart: fmtDate(mondayOf(today())), leadMinutes: 15, maxWeeks: 16,
        periodTimes: defaultPeriods(),
        apiBase: '', apiKey: '', model: '', visionModel: ''
      },
      courses: [], exceptions: []
    };
  }
  function makeCourse(row) {
    const [name, code, teacher, weekday, ps, pe, location, category, sw, ew, parity, note] = row;
    return {
      id: uid(), name, code, teacher, weekday, periodStart: ps, periodEnd: pe,
      location, campus: DEFAULT_META.campus, category, startWeek: sw, endWeek: ew,
      parity, note, progress: '', materials: '', homework: ''
    };
  }
  function normalizeCourse(c, metaCampus) {
    const arr = asPeriods(c.periods || (c.periodStart ? [c.periodStart] : [1]));
    const ps = Number(c.periodStart) || arr[0] || 1;
    const pe = Number(c.periodEnd) || arr[arr.length - 1] || ps;
    return {
      id: c.id || uid(), name: c.name || '', code: c.code || '', teacher: c.teacher || '',
      weekday: Number(c.weekday) || 1, periodStart: ps, periodEnd: Math.max(ps, pe),
      location: c.location || '', campus: c.campus || metaCampus || DEFAULT_META.campus,
      category: c.category || '理论',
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
        const meta = Object.assign({}, base.meta, d.meta || {});
        const settings = Object.assign(base.settings, d.settings || {});
        if (Array.isArray(settings.periodTimes)) {
          const arr = settings.periodTimes.slice();
          while (arr.length < 11) arr.push(REAL_PERIODS[arr.length] || ['00:00', '00:00']);
          settings.periodTimes = { '成都校区': arr.map(x => x.slice()), '什邡校区': arr.map(x => x.slice()) };
        }
        let courses;
        const legacy = (!d.version || d.version < 2) && Array.isArray(d.courses) && d.courses.length &&
          d.courses.every(c => LEGACY_NAMES.has(c.name));
        if (legacy) courses = REAL_SAMPLE.map(makeCourse);
        else courses = (Array.isArray(d.courses) ? d.courses : []).map(c => normalizeCourse(c, meta.campus));
        return { version: 2, meta, settings, courses, exceptions: Array.isArray(d.exceptions) ? d.exceptions : [] };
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
    catch (e) { memoryFallback = data; toast('浏览器本地存储不可用，本次数据仅保留在内存中'); }
  }
  let data = loadData();

  // ============ 查询引擎（确定性，不经过 AI） ============
  function weekInfo(day) {
    const week = Math.floor(dayDiff(day, parseDate(data.settings.semesterStart)) / 7) + 1;
    return { week, parity: (week % 2 === 0) ? 'even' : 'odd' };
  }
  function getTimes(campus) {
    const pt = data.settings.periodTimes;
    if (Array.isArray(pt)) return pt;
    return pt[campus] || pt[data.meta.campus] || pt['成都校区'] || REAL_PERIODS;
  }
  function periodBounds(p, campus) {
    const t = getTimes(campus);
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
    const exc = data.exceptions.find(e => e.date === ds);
    if (exc && exc.kind === '停课') return { wd: isoWeekday(day), closed: true, exc };
    let wd = isoWeekday(day);
    if (exc && exc.kind === '补课' && exc.targetWeekday) wd = Number(exc.targetWeekday);
    return { wd, closed: false, exc };
  }
  function coursesOn(day) {
    const { week, parity } = weekInfo(day);
    const eff = effectiveWeekday(day);
    if (eff.closed) return [];
    const out = [];
    data.courses.forEach(c => {
      if (Number(c.weekday) !== eff.wd || !hit(c, week, parity)) return;
      const b0 = periodBounds(c.periodStart, c.campus);
      const b1 = periodBounds(c.periodEnd, c.campus);
      out.push({ course: c, periodStart: c.periodStart, periodEnd: c.periodEnd,
        start: b0[0], end: b1[1], week, date: fmtDate(day) });
    });
    return out.sort((a, b) => a.periodStart - b.periodStart || minutesOf(a.start) - minutesOf(b.start));
  }
  function coursesInWeek(day) {
    const mon = mondayOf(day), out = {};
    for (let i = 1; i <= 7; i++) out[i] = coursesOn(addDays(mon, i - 1));
    return out;
  }
  function candidates(day, s, e) {
    const { week, parity } = weekInfo(day);
    const eff = effectiveWeekday(day);
    if (eff.closed) return [];
    return data.courses
      .filter(c => Number(c.weekday) === eff.wd && c.periodStart <= e && c.periodEnd >= s)
      .map(c => ({ course: c, active: hit(c, week, parity) }))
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
  function periodState(e, now) {
    const nowM = now.getHours() * 60 + now.getMinutes();
    const st = minutesOf(e.start), ed = minutesOf(e.end);
    if (nowM > ed) return ['已结束', 'pill-past'];
    if (nowM >= st) return ['进行中', 'pill-now'];
    if (st - nowM <= 60) return ['即将开始', 'pill-soon'];
    return ['待上课', ''];
  }

  // ============ 通用 UI ============
  let toastTimer = null;
  function toast(msg) {
    const el = $('toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3600);
  }
  function openModal(opt) {
    $('modalTitle').textContent = opt.title || '提示';
    $('modalBody').innerHTML = opt.body || '';
    const foot = $('modalFoot'); foot.innerHTML = '';
    (opt.buttons || [{ label: '关闭' }]).forEach(b => {
      const btn = document.createElement('button');
      btn.className = 'btn ' + (b.primary ? 'btn-primary' : 'btn-ghost');
      btn.textContent = b.label;
      btn.onclick = () => { if (b.onClick) b.onClick(); else closeModal(); };
      foot.appendChild(btn);
    });
    $('modal').classList.remove('hidden');
  }
  function closeModal() { $('modal').classList.add('hidden'); }
  $('modalClose').onclick = closeModal;
  $('modalMask').onclick = closeModal;

  function tableHtml(cols, rows, emptyText, emptyHtml) {
    let h = '<thead><tr>' + cols.map(c => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>';
    if (!rows.length) h += '<tr><td class="empty" colspan="' + cols.length + '">' +
      (emptyHtml || esc(emptyText || '暂无数据')) + '</td></tr>';
    else rows.forEach(r => { h += '<tr>' + r.map(c => '<td>' + c + '</td>').join('') + '</tr>'; });
    return h + '</tbody>';
  }
  function emptyState(title, desc, buttons) {
    return '<div class="empty-state"><div class="empty-ico"><svg class="ico"><use href="#i-empty"/></svg></div>' +
      '<b>' + esc(title) + '</b><p>' + esc(desc) + '</p>' +
      '<div class="btn-row">' + (buttons || '') + '</div></div>';
  }

  // ============ 页面状态 ============
  let viewDay = today(), viewWeek = false, editingId = null, ptCampus = DEFAULT_META.campus;

  function updateTopStatus() {
    const d = today();
    $('todayLabel').textContent = fmtDate(d) + ' ' + WEEK_NAMES[isoWeekday(d)];
    const aiOk = aiEnabled();
    $('aiBadge').textContent = aiOk ? 'AI 已配置' : 'AI 未配置 · 自动降级';
    $('aiBadge').className = 'badge ' + (aiOk ? 'badge-ok' : '');
    const n = nextCourse(new Date());
    $('sideNext').textContent = n
      ? n.course.name + '\n' + n.date + ' ' + slotLabel(n.course) + ' ' + n.start + '\n' + locationFull(n.course)
      : '近期没有课程';
  }

  // ============ 课表信息条 ============
  function renderMeta() {
    const m = data.meta || {}, wi = weekInfo(today());
    const items = [
      ['班级名称', m.className || '未填写'],
      ['所属专业', m.major || '未填写'],
      ['学年学期', m.term || '未填写'],
      ['当前周次', '第 ' + wi.week + ' 周 · ' + (wi.parity === 'odd' ? '单周' : '双周')],
      ['校区 / 节次', (m.campus || '成都校区') + ' · 11 节'],
      ['应修学分 / 人数', (m.credit || '—') + ' / ' + (m.people || '—')]
    ];
    $('metaCard').innerHTML = items.map(x =>
      '<div class="meta-item"><div class="mk">' + esc(x[0]) + '</div><div class="mv">' + esc(x[1]) + '</div></div>').join('');
  }

  // ============ 数据概览（Hero） ============
  function renderHero() {
    const d = today(), isToday = fmtDate(viewDay) === fmtDate(d);
    const focus = viewWeek ? mondayOf(viewDay) : viewDay;
    $('heroLabel').textContent = viewWeek ? '本周概览' : (isToday ? '今天' : '所选日期');
    $('heroDate').textContent = viewWeek
      ? cnDate(focus) + ' – ' + cnDate(addDays(focus, 6))
      : cnDate(viewDay) + '　' + WEEK_NAMES[isoWeekday(viewDay)];

    const todayList = coursesOn(d);
    const week = coursesInWeek(d);
    const weekCount = Object.values(week).reduce((s, x) => s + x.length, 0);
    $('statToday').textContent = todayList.length;
    $('statWeek').textContent = weekCount;

    const n = nextCourse(new Date());
    if (!n) $('statNext').textContent = '—';
    else {
      const diff = Math.round((n.startDt - new Date()) / 60000);
      $('statNext').textContent = diff < 0 ? '进行中'
        : (diff > 1440 ? Math.floor(diff / 1440) + ' 天'
          : (diff > 180 ? Math.round(diff / 60) + ' 时' : diff + ' 分'));
    }

    const wi = weekInfo(viewWeek ? focus : viewDay);
    let desc = (data.meta.className ? '班级 ' + data.meta.className + ' · ' : '') + '第 ' + wi.week + ' 周 · ' + (wi.parity === 'odd' ? '单周' : '双周');
    const exc = data.exceptions.find(x => x.date === fmtDate(viewDay));
    if (viewWeek) desc += ' · 本周共 ' + weekCount + ' 节次';
    else if (exc && exc.kind === '停课') desc += ' · 今日停课，好好休息';
    else if (exc && exc.kind === '补课') desc += ' · 今日按' + (WEEK_NAMES[exc.targetWeekday] || '') + '课表补课';
    else if (todayList.length && isToday) desc += ' · 今天 ' + todayList.length + ' 节，最早 ' + todayList[0].start + ' 开始';
    else if (!todayList.length) desc += ' · 这一天没有课';
    $('heroDesc').textContent = desc;
  }

  // ============ 今日 / 本周 ============
  function renderToday() {
    $('viewTitle').textContent = viewWeek
      ? '本周视图 · ' + fmtDate(mondayOf(viewDay)) + ' ~ ' + fmtDate(addDays(mondayOf(viewDay), 6))
      : '当日视图 · ' + fmtDate(viewDay) + ' ' + WEEK_NAMES[isoWeekday(viewDay)];
    $('btnToggleView').textContent = viewWeek ? '切换今日视图' : '切换本周视图';
    $('tableTitle').textContent = viewWeek ? '本周课程表（按连堂大节）' : '当日课程';
    renderHero();

    const n = nextCourse(new Date());
    $('nextCardBody').innerHTML = n
      ? [['课程', n.course.name], ['时间', n.date + ' ' + WEEK_NAMES[isoWeekday(parseDate(n.date))] + ' ' + slotLabel(n.course) + ' ' + n.start + '-' + n.end],
         ['地点', locationFull(n.course)], ['教师', n.course.teacher || '未填写'],
         ['周次 / 代码', weekLabel(n.course) + ' · ' + (n.course.code || '无')],
         ['携带要求', n.course.materials || '无'], ['最新进度', n.course.progress || '无']]
        .map((x, i) => '<div class="next-item' + (i === 1 || i === 4 ? ' wide' : '') + '"><div class="k">' + x[0] + '</div><div class="v">' + esc(x[1]) + '</div></div>').join('')
      : '<div class="next-empty">近期没有课程安排，可到「课表维护」载入示例课表或录入自己的课程。</div>';

    if (viewWeek) {
      const mon = mondayOf(viewDay);
      let g = '<div class="week-grid"><div class="wg-head">节次 / 时间</div>';
      for (let i = 1; i <= 7; i++) {
        const cd = addDays(mon, i - 1);
        const isT = fmtDate(cd) === fmtDate(today());
        g += '<div class="wg-head' + (isT ? ' today-col' : '') + '">' + WEEK_NAMES[i] +
          '<br><span style="font-weight:400;font-size:10.5px">' + (cd.getMonth() + 1) + '/' + cd.getDate() + '</span></div>';
      }
      for (const [s, e] of SLOTS) {
        const b0 = periodBounds(s), b1 = periodBounds(e);
        g += '<div class="wg-period"><span class="wg-slot">' + (s === e ? '第' + s + '节' : '第' + s + '-' + e + '节') +
          '<span>' + b0[0] + '-' + b1[1] + '</span></span></div>';
        for (let wd = 1; wd <= 7; wd++) {
          const day = addDays(mon, wd - 1);
          const eff = effectiveWeekday(day);
          const chips = eff.closed ? '<span class="tag-week">停课</span>' : candidates(day, s, e).map(x => {
            const c = x.course;
            return '<div class="wg-chip c' + colorIndex(c.name) + (x.active ? ' active' : ' dim') + '">' +
              (x.active ? '<span class="tag-now">本周</span>' : '') +
              '<b>' + esc(c.name) + '</b>' +
              '<div class="chip-line"><span class="tag-week">' + esc(weekLabel(c)) + '</span>' +
              '<span class="chip-code">' + esc(c.code || '') + '</span></div>' +
              '<div class="chip-meta">' + esc(locationFull(c)) + (c.teacher ? ' · ' + esc(c.teacher) : '') + '</div></div>';
          }).join('');
          g += '<div class="wg-cell">' + chips + '</div>';
        }
      }
      g += '</div>';
      $('todayTableWrap').innerHTML = '<div class="table-scroll">' + g + '</div>';
    } else {
      const list = coursesOn(viewDay);
      if (!list.length) {
        const noCourse = data.courses.length === 0;
        $('todayTableWrap').innerHTML = emptyState(
          noCourse ? '还没有课程' : '这一天没有课',
          noCourse ? '先载入示例课表看看真实课表结构，或者直接录入自己的课程。' : '可以切到本周视图看看整周安排，或翻到下一天。',
          noCourse
            ? '<button class="btn btn-primary" data-action="sample">载入示例课表</button><button class="btn btn-ghost" data-action="addcourse">手动录入</button>'
            : '<button class="btn btn-primary" data-action="week">看本周课表</button><button class="btn btn-ghost" data-action="today">回到今天</button>');
        return;
      }
      const now = new Date();
      const rows = list.map(e => {
        const c = e.course, st = periodState(e, now);
        return [
          WEEK_NAMES[isoWeekday(parseDate(e.date))] + ' 第' + e.week + '周',
          '<span class="pill ' + st[1] + '">' + slotLabel(c) + '</span>',
          e.start + '-' + e.end,
          '<span class="course-name">' + esc(c.name) + '</span><span class="cell-sub">' + esc(c.code || '无代码') + '</span>',
          esc(c.teacher || '—'),
          esc(locationFull(c)),
          '<span class="pill">' + esc(weekLabel(c)) + '</span>',
          esc(c.category || '理论'),
          '<span class="pill ' + st[1] + '">' + st[0] + '</span>'
        ];
      });
      $('todayTableWrap').innerHTML = '<div class="table-scroll"><table class="grid" id="todayTable">' +
        tableHtml(['日期', '连堂大节', '时间', '课程 / 代码', '教师', '地点（校区）', '周次', '类别', '状态'], rows, '当天没有课程') + '</table></div>';
    }
  }

  // ============ 课表维护 ============
  function renderCourses() {
    const rows = data.courses.map(c => [
      '<span class="course-name">' + esc(c.name) + '</span><span class="cell-sub">' + esc(c.code || '—') + '</span>',
      WEEK_NAMES[c.weekday] || '', slotLabel(c), esc(c.teacher || '—'),
      esc(locationFull(c)),
      '<span class="pill">' + esc(weekLabel(c)) + '</span>', esc(c.category || '理论'),
      '<div class="row-actions"><button class="link-btn" data-edit="' + esc(c.id) + '">修改</button>' +
      '<button class="link-btn del" data-del="' + esc(c.id) + '">删除</button></div>'
    ]);
    const emptyHtml = emptyState('还没有课程', '按真实课表字段在左边填一条试试，或者载入示例课表。',
      '<button class="btn btn-primary" data-action="sample">载入示例课表</button><button class="btn btn-ghost" data-action="addcourse">手动录入</button>');
    $('courseTable').innerHTML = tableHtml(
      ['课程 / 代码', '星期', '连堂大节', '教师', '地点（校区）', '周次', '类别', '操作'], rows, '', emptyHtml);
    $('courseCount').textContent = '共 ' + data.courses.length + ' 条';
    $('courseTable').querySelectorAll('[data-edit]').forEach(b => b.onclick = () => fillCourseForm(b.dataset.edit));
    $('courseTable').querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      const c = data.courses.find(x => x.id === b.dataset.del);
      openModal({ title: '删除课程', body: '确定删除「' + esc(c ? c.name : '') + '」（' + esc(c ? slotLabel(c) : '') + '）吗？',
        buttons: [{ label: '取消' }, { label: '删除', primary: true, onClick: () => {
          data.courses = data.courses.filter(x => x.id !== b.dataset.del); saveData(); closeModal(); refreshAll(); toast('已删除');
        } }] });
    });
  }
  function fillCourseForm(id) {
    const c = data.courses.find(x => x.id === id); if (!c) return;
    editingId = id;
    $('fName').value = c.name; $('fCode').value = c.code || ''; $('fTeacher').value = c.teacher || '';
    $('fWeekday').value = c.weekday; $('fPeriodStart').value = c.periodStart; $('fPeriodEnd').value = c.periodEnd;
    $('fLocation').value = c.location || ''; $('fCampus').value = c.campus || '';
    $('fCategory').value = c.category || '理论'; $('fStartWeek').value = c.startWeek || 1;
    $('fEndWeek').value = c.endWeek || 16; $('fParity').value = c.parity || 'all'; $('fNote').value = c.note || '';
    $('formTitle').textContent = '修改课程'; $('btnSaveCourse').textContent = '保存修改';
    $('formHint').textContent = '正在修改：' + c.name;
    switchPage('courses');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function clearCourseForm() {
    editingId = null; $('courseForm').reset();
    $('fWeekday').value = 1; $('fPeriodStart').value = 1; $('fPeriodEnd').value = 2;
    $('fCampus').value = data.meta.campus || '成都校区'; $('fCategory').value = '理论';
    $('fStartWeek').value = 1; $('fEndWeek').value = 16; $('fParity').value = 'all';
    $('formTitle').textContent = '新增课程'; $('btnSaveCourse').textContent = '新增课程';
    $('formHint').textContent = '点击表格中的「修改」可编辑已有课程';
  }
  function loadSample() {
    REAL_SAMPLE.forEach(r => data.courses.push(makeCourse(r)));
    saveData(); refreshAll(); renderSampleTip(); toast('已载入示例课表（' + REAL_SAMPLE.length + ' 条）');
  }

  // ============ 例外日期 ============
  function renderExceptions() {
    const rows = data.exceptions.map(e => [
      e.date, '<span class="pill ' + (e.kind === '停课' ? 'pill-exc' : 'pill-soon') + '">' + esc(e.kind) + '</span>',
      e.targetWeekday ? WEEK_NAMES[e.targetWeekday] : '—', esc(e.note || '—'),
      '<div class="row-actions"><button class="link-btn del" data-exdel="' + esc(e.date) + '">删除</button></div>'
    ]);
    const emptyHtml = emptyState('还没有调课或停课', '放假、停课、补课在这里登记一次，查询、下一节课和提醒都会自动跟着变。', '');
    $('excTable').innerHTML = tableHtml(['日期', '类型', '参照星期', '备注', '操作'], rows, '', emptyHtml);
    $('excCount').textContent = '共 ' + data.exceptions.length + ' 条';
    $('excTable').querySelectorAll('[data-exdel]').forEach(b => b.onclick = () => {
      data.exceptions = data.exceptions.filter(x => x.date !== b.dataset.exdel);
      saveData(); refreshAll(); toast('已删除例外日期');
    });
  }

  // ============ 架构 / 设置 ============
  function renderArchitecture() {
    $('moduleTable').innerHTML = tableHtml(['编号', '功能模块', '类型', '功能说明'],
      MODULES.map(m => ['<b>' + m[0] + '</b>', esc(m[1]), m[2], '<span class="wrap-cell">' + esc(m[3]) + '</span>']));
  }
  function renderPeriodTable() {
    const arr = getTimes(ptCampus);
    let h = '<thead><tr><th>节次</th><th>所属连堂大节</th><th>上课时间</th><th>下课时间</th></tr></thead><tbody>';
    for (let i = 0; i < 11; i++) {
      const slot = SLOTS.find(([a, b]) => a <= i + 1 && b >= i + 1);
      const sl = slot ? (slot[0] === slot[1] ? '第' + slot[0] + '节' : '第' + slot[0] + '-' + slot[1] + '节') : '—';
      h += '<tr><td class="pt-no">第' + (i + 1) + '节</td><td class="pt-slot">' + sl + '</td>' +
        '<td><input type="time" id="pt_' + i + '_s" value="' + esc(arr[i][0]) + '"></td>' +
        '<td><input type="time" id="pt_' + i + '_e" value="' + esc(arr[i][1]) + '"></td></tr>';
    }
    $('periodTable').innerHTML = h + '</tbody>';
    $('ptCampus').value = ptCampus;
  }
  function readPeriodInputs() {
    const pt = data.settings.periodTimes;
    if (Array.isArray(pt)) data.settings.periodTimes = defaultPeriods();
    const arr = getTimes(ptCampus).map(x => x.slice());
    for (let i = 0; i < 11; i++) {
      const s = $('pt_' + i + '_s'), e = $('pt_' + i + '_e');
      if (s && e && s.value && e.value) arr[i] = [s.value, e.value];
    }
    data.settings.periodTimes[ptCampus] = arr;
  }
  function renderSettings() {
    const s = data.settings, m = data.meta || {};
    $('mClass').value = m.className || ''; $('mMajor').value = m.major || '';
    $('mTerm').value = m.term || ''; $('mCredit').value = m.credit || '';
    $('mPeople').value = m.people || ''; $('mCampus').value = m.campus || '';
    $('sSemester').value = s.semesterStart; $('sLead').value = s.leadMinutes;
    $('sWeeks').value = s.maxWeeks; $('sApiBase').value = s.apiBase || '';
    $('sApiKey').value = s.apiKey || ''; $('sModel').value = s.model || '';
    $('sVisionModel').value = s.visionModel || '';
    renderPeriodTable();
    const wi = weekInfo(today());
    $('statusList').innerHTML = [
      ['课程记录', data.courses.length + ' 条'], ['例外日期', data.exceptions.length + ' 条'],
      ['数据类型', isSampleData() ? '真实结构示例课表' : '自定义课表'],
      ['班级 / 学期', (m.className || '—') + ' / ' + (m.term || '—')],
      ['当前周次', '第 ' + wi.week + ' 周（' + (wi.parity === 'odd' ? '单周' : '双周') + '）'],
      ['学期第一周', s.semesterStart], ['学期周数', s.maxWeeks + ' 周'],
      ['节次 / 校区', '11 节 · 成都 / 什邡两套作息'],
      ['提前提醒', s.leadMinutes + ' 分钟'], ['AI 状态', aiEnabled() ? '已配置（可调用）' : '未配置（自动降级）'],
      ['数据存储', 'localStorage · ' + STORAGE_KEY],
      ['提醒链路', '页面保持打开时运行中']
    ].map(x => '<div class="status-row"><span>' + esc(x[0]) + '</span><span>' + esc(x[1]) + '</span></div>').join('');
  }

  // ============ 新用户引导 ============
  function isSampleData() {
    if (!data.courses.length) return false;
    const names = new Set(REAL_SAMPLE.map(r => r[0]));
    return data.courses.every(c => names.has(c.name) && c.code);
  }
  function getOnboard() { try { return JSON.parse(localStorage.getItem(ONBOARD_KEY) || '{}'); } catch (e) { return {}; } }
  function setOnboard(o) { try { localStorage.setItem(ONBOARD_KEY, JSON.stringify(o)); } catch (e) { /* 忽略 */ } }
  function markOnboard(n) { const st = getOnboard(); st['s' + n] = true; setOnboard(st); renderOnboard(); }
  function renderOnboard() {
    const st = getOnboard();
    if (st.closed) { $('onboard').classList.add('hidden'); return; }
    $('onboard').classList.remove('hidden');
    document.querySelectorAll('.onboard-step').forEach(b => b.classList.toggle('done', !!st['s' + b.dataset.step]));
    const done = ['s1', 's2', 's3'].filter(k => st[k]).length;
    $('onboardSub').textContent = done >= 3
      ? '三步都走完了，已经会用啦 · 可点右上角 × 收起'
      : (done ? '已完成 ' + done + '/3 步，继续点下面的卡片' : '已载入一张真实班级课表（含连堂、单双周、校区教室），跟着点一遍就会用了');
  }
  function renderSampleTip() { $('sampleTip').classList.toggle('hidden', !isSampleData()); }

  function openGuide() {
    const body =
      '<h4>这是一个什么工具</h4>' +
      '<p>按大学班级课表的真实结构管理课程：连堂大节、周次区间与单双周、课程代码、教师、校区教学楼教室。可以直接用大白话问「明天下午有啥课」。<b>不用联网、不用配 AI 也能完整使用。</b></p>' +
      '<h4>三步开始</h4>' +
      '<div class="guide-grid">' +
      '<div class="guide-card"><div class="g-no">1</div><b>先看看</b><small>首页已载入一张真实班级课表：看今日课程、本周 7 列大节网格、下一节课卡片和表头信息。</small></div>' +
      '<div class="guide-card"><div class="g-no">2</div><b>问一句</b><small>到「AI 助手」点一句示例，比如「明天下午有啥课」，或说「把机器学习进度更新到第三章」。</small></div>' +
      '<div class="guide-card"><div class="g-no">3</div><b>换成我的</b><small>到「课表维护」清空示例，按真实字段录自己的课；再到「设置」改学期第一周周一和 11 节作息。</small></div>' +
      '</div>' +
      '<h4>真实课表怎么对应</h4>' +
      '<ul class="guide-list">' +
      '<li><b>连堂大节</b>：1-2、3-4、5-6、7-8 各占一格，晚上 9、10、11 节各占一格，共 11 节。</li>' +
      '<li><b>周次 + 单双周</b>：1-16 全周、1-15单 单周、2-16双 双周、9-15单 限定周次单周、10 仅第 10 周。</li>' +
      '<li><b>同格多课</b>：一个格子按单双周排几门课时，分别录成多条，网格并列显示并给本周生效的标「本周」。</li>' +
      '<li><b>字段</b>：课程名、课程代码、教师、星期、起止节、教学楼教室、校区、类别、周次、单双周、备注。</li>' +
      '</ul>' +
      '<h4>六个页签分别做什么</h4>' +
      '<ul class="guide-list">' +
      '<li><b>今日 / 本周</b>：看课、翻日期、切本周大节网格、导出 ICS 日历或课表图片。</li>' +
      '<li><b>课表维护</b>：增删改课程；支持截图智能导入（AI 可选）。</li>' +
      '<li><b>调课停课日</b>：登记放假停课、补课按哪天课表上，查询和提醒自动修正。</li>' +
      '<li><b>AI 助手</b>：自然语言问答与写入，写入前弹窗确认。不配 API 就走本地规则。</li>' +
      '<li><b>架构说明</b>：报告 / 答辩用的四层结构、降级流程和 F1–F9 模块对照表。</li>' +
      '<li><b>设置</b>：课表表头信息、学期起始、11 节作息时间表（分校区）、提醒量、AI 接口、数据备份与常见问题。</li>' +
      '</ul>' +
      '<h4>几个小提醒</h4>' +
      '<ul class="guide-list">' +
      '<li>数据只存在你自己的浏览器里，换设备用「导出 / 导入数据 JSON」迁移。</li>' +
      '<li>网页注册不了系统级全局热键，Ctrl+Shift+T 只在当前页面生效；通知需页面保持打开。</li>' +
      '<li>快捷键和通知之外，全部功能离线可用；AI 失败会自动降级，不会打断使用。</li>' +
      '</ul>';
    openModal({ title: '使用指南 · 1 分钟看懂', body, buttons: [
      { label: '载入示例课表', onClick: () => { loadSample(); closeModal(); markOnboard(1); } },
      { label: '去录入我的课表', onClick: () => { closeModal(); goMine(); } },
      { label: '知道了', primary: true }
    ] });
  }
  function goMine() {
    switchPage('courses');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (!isSampleData()) { $('fName').focus(); toast('在左侧表单填好课程信息，点「新增课程」即可'); return; }
    openModal({
      title: '换成我自己的课表',
      body: '当前是示例课表。要清空示例、开始录入自己的课程吗？<br><br>建议之后到「设置」把「学期第一周周一」和「作息时间表」改成真实值。',
      buttons: [
        { label: '先不清空' },
        { label: '清空并开始录入', primary: true, onClick: () => {
          data.courses = []; data.exceptions = []; saveData(); closeModal(); refreshAll(); renderSampleTip();
          markOnboard(3); $('fName').focus();
          toast('已清空示例，现在可以在左侧录入自己的课程');
        } }
      ]
    });
  }

  // ============ AI 增强层 ============
  function aiEnabled() {
    const s = data.settings;
    return !!(s.apiBase && s.apiKey && s.model);
  }
  function apiUrl() {
    const b = data.settings.apiBase.replace(/\/+$/, '');
    if (b.endsWith('/chat/completions')) return b;
    if (b.endsWith('/v1')) return b + '/chat/completions';
    return b + '/v1/chat/completions';
  }
  async function chat(system, user, opts) {
    opts = opts || {};
    if (!aiEnabled()) throw new Error('未配置 AI 接口');
    const content = opts.image
      ? [{ type: 'text', text: user }, { type: 'image_url', image_url: { url: opts.image } }]
      : user;
    const body = {
      model: (opts.image && data.settings.visionModel) || data.settings.model,
      messages: [{ role: 'system', content: system }, { role: 'user', content: content }],
      temperature: 0.1
    };
    if (opts.json !== false) body.response_format = { type: 'json_object' };
    async function once() {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 25000);
      try {
        const resp = await fetch(apiUrl(), {
          method: 'POST', signal: ctl.signal,
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + data.settings.apiKey },
          body: JSON.stringify(body)
        });
        if (!resp.ok) {
          const detail = (await resp.text()).slice(0, 200);
          if (resp.status === 400 && /response_format/.test(detail) && body.response_format) {
            delete body.response_format;
            return { retry: true };
          }
          throw new Error('HTTP ' + resp.status + ' ' + detail);
        }
        const j = await resp.json();
        return { text: j.choices[0].message.content };
      } finally { clearTimeout(timer); }
    }
    let r = await once();
    if (r.retry) r = await once();
    return r.text;
  }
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
          id: uid(), name, code: String(it.code || it.course_code || ''),
          teacher: String(it.teacher || ''), weekday: wd,
          periodStart: ps, periodEnd: Math.max(ps, Math.min(11, pe)),
          location: String(it.location || it.place || ''),
          campus: String(it.campus || data.meta.campus || '成都校区'),
          category: String(it.category || '理论'),
          startWeek: Number(it.start_week || it.startWeek || 1) || 1,
          endWeek: Number(it.end_week || it.endWeek || 16) || 16,
          parity, note: String(it.note || ''),
          progress: '', materials: '', homework: ''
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
  async function llmQuery(text) {
    const names = [...new Set(data.courses.map(c => c.name))].join('、') || '无';
    const sys = '你是课表查询的意图解析器，只输出 JSON，不要解释。今天是 ' + fmtDate(today()) +
      '，已知课程名：' + names + '。课表共 11 节，按连堂大节排课。字段：scope(day/week)、date(YYYY-MM-DD)、period_range(两个整数，按小节编号 1-11)、course(课程名或null)、want(list/count/time)。';
    const o = looseJson(await chat(sys, text));
    const pr = o.period_range || [1, 11];
    return { scope: o.scope === 'week' ? 'week' : 'day', date: o.date || fmtDate(today()),
      periodRange: [Number(pr[0]) || 1, Number(pr[1]) || 11], course: o.course || null,
      want: o.want || 'list' };
  }
  function answerQuery(cond) {
    const d = parseDate(cond.date);
    const days = cond.scope === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(mondayOf(d), i)) : [d];
    let list = days.flatMap(x => coursesOn(x));
    const [lo, hi] = cond.periodRange;
    list = list.filter(e => e.periodStart <= hi && e.periodEnd >= lo);
    const c = cond.course ? findCourse(cond.course) : null;
    if (cond.course) list = c ? list.filter(e => e.course.name === c.name) : [];
    const lines = list.map(e => {
      const cc = e.course;
      return WEEK_NAMES[isoWeekday(parseDate(e.date))] + ' ' + slotLabel(cc) + ' ' + e.start + '-' + e.end +
        '  ' + cc.name + '（' + (cc.code || '无代码') + '）' + (cc.teacher ? ' ' + cc.teacher : '') +
        ' @' + locationFull(cc) + ' [' + weekLabel(cc) + ']' +
        (extraText(cc) ? '  ' + extraText(cc) : '');
    });
    const echo = '查询条件：' + cond.date + '（' + (cond.scope === 'week' ? '本周' : '当天') + '） 第' + lo + '-' + hi + '节' +
      (cond.course ? '  课程=' + cond.course : '');
    return echo + '\n' + (cond.want === 'count' ? '共 ' + lines.length + ' 节课。' :
      (lines.length ? lines.join('\n') : '没有查到符合条件的课程。'));
  }

  function cleanValue(v) {
    return String(v || '').trim().replace(/^(?:更新为|更新到|修改为|改为|改到|更新|修改|设置|变成|是|为|到)+/, '').trim();
  }
  function parseWriteLocal(text) {
    const mon = mondayOf(today());
    let m = text.match(/([一二三四五六日天])\s*(?:停课|不上课|没课)/);
    if (m) { const d = addDays(mon, WEEK_CN[m[1]] - 1);
      return { action: 'exception', kind: '停课', date: fmtDate(d), targetWeekday: null, value: '', display: fmtDate(d) + ' 标记为停课' }; }
    m = text.match(/([一二三四五六日天])\s*(?:上|改上|补)\s*([一二三四五六日天])\s*的?课/);
    if (m) { const d = addDays(mon, WEEK_CN[m[1]] - 1), tw = WEEK_CN[m[2]];
      return { action: 'exception', kind: '补课', date: fmtDate(d), targetWeekday: tw, value: '',
        display: fmtDate(d) + ' 补课，按' + WEEK_NAMES[tw] + '课表上课' }; }
    const patterns = [
      [/(.+?)(?:的)?(?:地点|教室)\s*(?:改为|改到|在|是)\s*(.+)/, 'location', '地点'],
      [/(.+?)(?:的)?(?:进度|学到|讲到|上到)\s*(.+)/, 'progress', '进度'],
      [/(.+?)(?:的)?作业\s*[:：]?\s*(.+)/, 'homework', '作业'],
      [/(.+?)\s*带\s*(.+)/, 'materials', '携带要求']
    ];
    for (const [re, action, label] of patterns) {
      const mm = text.match(re); if (!mm) continue;
      const hint = mm[1].trim().replace(/^[，。把将请帮我\s]+/, ''), val = cleanValue(mm[2]);
      const c = findCourse(hint); if (!c || !val) return null;
      return { action, courseId: c.id, courseName: c.name, value: val,
        display: '把「' + c.name + '」的' + label + '更新为：' + val };
    }
    return null;
  }
  async function llmWrite(text) {
    const sys = '你是课表信息写入解析器，把一句话转成结构化更新，只输出 JSON。字段：action(progress/materials/homework/location/exception)、course(课程名)、value(新内容)、kind(停课/补课)、date(YYYY-MM-DD)、target_weekday(1-7或null)。今天是 ' + fmtDate(today()) + '。';
    const o = looseJson(await chat(sys, text));
    if (['progress', 'materials', 'homework', 'location'].includes(o.action)) {
      const c = findCourse(o.course || ''), val = cleanValue(o.value || '');
      if (!c || !val) return null;
      const label = { progress: '进度', materials: '携带要求', homework: '作业', location: '地点' }[o.action];
      return { action: o.action, courseId: c.id, courseName: c.name, value: val,
        display: '把「' + c.name + '」的' + label + '更新为：' + val };
    }
    if (o.action === 'exception') {
      const d = o.date || fmtDate(today()), tw = o.target_weekday ? Number(o.target_weekday) : null;
      return { action: 'exception', kind: o.kind || '停课', date: d, targetWeekday: tw, value: '',
        display: d + ' ' + (o.kind || '停课') + (tw ? '，按' + WEEK_NAMES[tw] + '课表' : '') };
    }
    return null;
  }
  function applyAction(a) {
    if (a.action === 'exception') {
      data.exceptions = data.exceptions.filter(x => x.date !== a.date);
      data.exceptions.push({ date: a.date, kind: a.kind, targetWeekday: a.targetWeekday, note: '' });
    } else {
      const c = data.courses.find(x => x.id === a.courseId);
      if (!c) return '找不到对应课程，未写入。';
      c[a.action] = a.value;
    }
    saveData(); refreshAll(); renderSampleTip();
    return '已保存：' + a.display;
  }
  function logAI(q, a, tag) {
    const box = $('aiLog');
    const div = document.createElement('div'); div.className = 'log-block';
    div.innerHTML = (q ? '<div class="log-q">你：' + esc(q) + '</div>' : '') +
      '<div class="log-tag">[' + esc(tag) + ']</div>' +
      '<div class="log-a">' + esc(a) + '</div>';
    box.appendChild(div); box.scrollTop = box.scrollHeight;
  }

  // 截图智能导入
  async function importScreenshot(file) {
    if (!aiEnabled()) {
      openModal({ title: '自动降级', body: '未配置 AI 接口，截图识别不可用。<br><br>已降级为手动表单录入：请到「课表维护」逐条添加课程。',
        buttons: [{ label: '去手动录入', primary: true, onClick: () => { closeModal(); switchPage('courses'); } }, { label: '关闭' }] });
      return;
    }
    toast('正在识别截图…');
    const dataUrl = await new Promise((res, rej) => {
      const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file);
    });
    const sys = '你是大学班级课表截图识别助手。把图片中每个格子的课程逐条识别为 JSON，只输出 JSON，不要解释。' +
      '格式：{"courses":[{"name":"课程名","code":"课程代码如 E402197.03","teacher":"教师","weekday":"周一",' +
      '"period_start":1,"period_end":2,"location":"二教110","campus":"成都校区","category":"理论",' +
      '"start_week":1,"end_week":16,"parity":"all|odd|even","note":""}]}。' +
      '说明：课表按连堂大节排课，一格常见 1-2、3-4、5-6、7-8 节，晚上有 9、10、11 单节；' +
      'period_start / period_end 用小节编号 1-11，连堂写 1 和 2，单节两个数字相同。' +
      '括号里的周次如「1-16」「1-15单」「2-16双」「9-15单」「6-8双」「10」分别解析为 ' +
      'start_week/end_week 与 parity(odd=单, even=双, all=每周)；仅「10」表示起止周都为 10。' +
      '地点拆成教学楼教室 location（如 二教110 / 西教A303）与 campus（成都校区 / 什邡校区）。' +
      '同一格若按单双周排了多门课，必须分别输出多条记录，不要合并。看不清的字段留空字符串，不要编造。';
    let parsed;
    try { parsed = normalizeCourses(looseJson(await chat(sys, '请识别这张班级课表截图，输出结构化 JSON。', { image: dataUrl }))); }
    catch (e) {
      try { parsed = normalizeCourses(looseJson(await chat(sys, '上一次输出格式不合格，请严格按 JSON 重新输出课表。', { image: dataUrl }))); }
      catch (e2) {
        openModal({ title: '识别失败 · 自动降级', body: 'AI 接口调用失败：' + esc(e2.message) + '<br><br>已降级为手动表单录入。',
          buttons: [{ label: '去手动录入', primary: true, onClick: () => { closeModal(); switchPage('courses'); } }, { label: '关闭' }] });
        return;
      }
    }
    if (!parsed.courses.length) {
      openModal({ title: '未识别到课程', body: '模型没有返回有效课程，请改用手动录入。', buttons: [{ label: '关闭' }] });
      return;
    }
    showCalibrate(parsed);
  }
  function showCalibrate(parsed) {
    const rows = parsed.courses.map((c, i) =>
      '<tr data-i="' + i + '">' +
      '<td><input class="cal" data-k="name" value="' + esc(c.name) + '" style="width:140px"></td>' +
      '<td><select class="cal" data-k="weekday">' + WEEK_NAMES.slice(1).map((w, j) =>
        '<option value="' + (j + 1) + '"' + (j + 1 === c.weekday ? ' selected' : '') + '>' + w + '</option>').join('') + '</select></td>' +
      '<td><input class="cal" data-k="periods" value="' + esc(c.periodStart + '-' + c.periodEnd) + '" style="width:70px"></td>' +
      '<td><input class="cal" data-k="location" value="' + esc(c.location) + '" style="width:110px"></td>' +
      '<td><input class="cal" data-k="teacher" value="' + esc(c.teacher) + '" style="width:80px"></td>' +
      '<td>' + esc(c.code || '—') + '</td>' +
      '<td>' + esc(weekLabel(c)) + '</td></tr>').join('');
    const body = '<p>识别到 ' + parsed.courses.length + ' 条课程' +
      (parsed.errors.length ? '，' + parsed.errors.length + ' 项格式异常已跳过' : '') +
      '。请人工校准后确认入库（周次与代码为识别结果，如需修改请入库后在表格里点「修改」）。</p>' +
      '<div class="table-scroll"><table class="grid"><thead><tr>' +
      ['课程名', '星期', '连堂节次', '地点', '教师', '课程代码', '周次'].map(x => '<th>' + x + '</th>').join('') +
      '</tr></thead><tbody id="calBody">' + rows + '</tbody></table></div>';
    openModal({ title: '截图导入 · 人工校准', body,
      buttons: [{ label: '取消' }, { label: '确认入库', primary: true, onClick: () => {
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
        saveData(); closeModal(); refreshAll(); renderSampleTip(); switchPage('courses');
        toast('已入库 ' + parsed.courses.length + ' 条课程');
      } }] });
    document.querySelectorAll('#calBody input, #calBody select').forEach(el => {
      el.style.border = '1px solid var(--border-strong)'; el.style.borderRadius = '4px';
      el.style.padding = '4px 6px'; el.style.fontSize = '12.5px';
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
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SmartTimetableAssistant//PBL3-7//CN',
      'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:我的课表'];
    let n = 0;
    for (let i = 0; i < weeks * 7; i++) {
      const d = addDays(start, i), ds = fmtDate(d);
      coursesOn(d).forEach(e => {
        n++; const c = e.course;
        L.push('BEGIN:VEVENT', 'UID:' + c.id + '-' + ds + '-' + e.periodStart + '@smart-timetable',
          'DTSTAMP:' + stamp, 'DTSTART:' + icsUtc(ds, e.start), 'DTEND:' + icsUtc(ds, e.end),
          'SUMMARY:' + icsEsc(c.name), 'LOCATION:' + icsEsc(locationFull(c)),
          'DESCRIPTION:' + icsEsc('教师：' + (c.teacher || '') + '\n课程代码：' + (c.code || '') +
            '\n周次：第' + e.week + '周（' + weekLabel(c) + '）\n节次：' + slotLabel(c) +
            '\n类别：' + (c.category || '') + (extraText(c) ? '\n' + extraText(c) : '')), 'END:VEVENT');
      });
    }
    L.push('END:VCALENDAR');
    download('我的课表.ics', L.join('\r\n') + '\r\n', 'text/calendar;charset=utf-8');
    toast('已导出 ICS，共 ' + n + ' 条课程安排');
  }
  function exportPng() {
    const W = 1240, cellW = 164, timeW = 96, rowH = 76, headH = 46;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = headH + SLOTS.length * rowH;
    const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, cv.width, cv.height);
    g.strokeStyle = '#e5ebf3'; g.fillStyle = '#1b2635';
    g.font = '15px "Microsoft YaHei", sans-serif';
    g.fillText('连堂大节', 12, 28);
    for (let i = 0; i < 7; i++) g.fillText(WEEK_NAMES[i + 1], timeW + i * cellW + 10, 28);
    g.beginPath(); g.moveTo(0, headH - 2); g.lineTo(W, headH - 2); g.stroke();
    const mon = mondayOf(today());
    SLOTS.forEach(([s, e], si) => {
      const y = headH + si * rowH, b0 = periodBounds(s), b1 = periodBounds(e);
      g.fillStyle = '#566579'; g.font = '13px "Microsoft YaHei", sans-serif';
      g.fillText(s === e ? '第' + s + '节' : '第' + s + '-' + e + '节', 10, y + 26);
      g.fillStyle = '#8b98a9'; g.fillText(b0[0] + '-' + b1[1], 10, y + 46);
      g.strokeStyle = '#eef2f7'; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
      for (let wd = 1; wd <= 7; wd++) {
        const x = timeW + (wd - 1) * cellW;
        g.strokeStyle = '#f0f3f7'; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + rowH); g.stroke();
        const list = candidates(addDays(mon, wd - 1), s, e).filter(o => o.active).slice(0, 2);
        list.forEach((o, k) => {
          const c = o.course, cy = y + 18 + k * 30;
          g.fillStyle = '#1b2635'; g.font = '13px "Microsoft YaHei", sans-serif';
          g.fillText(c.name.slice(0, 11), x + 6, cy);
          g.fillStyle = '#566579'; g.font = '11px "Microsoft YaHei", sans-serif';
          g.fillText((c.location || '').slice(0, 14) + ' ' + weekLabel(c), x + 6, cy + 14);
        });
      }
    });
    const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = '我的课表.png';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    toast('课表图片已导出（按连堂大节）');
  }

  // ============ 定时提醒 ============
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
        const msg = '上课提醒：' + e.course.name + ' ' + slotLabel(e.course) + ' ' + e.start + ' @' + locationFull(e.course);
        toast(msg);
        try {
          if (window.Notification && Notification.permission === 'granted') new Notification('上课提醒', { body: msg });
        } catch (err) { /* 通知不可用不影响主流程 */ }
      }
    });
  }

  // ============ 页面切换 / 刷新 ============
  function switchPage(name) {
    document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.page === name));
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + name));
    if (name === 'settings') renderSettings();
  }
  function refreshAll() {
    updateTopStatus(); renderMeta(); renderToday(); renderCourses(); renderExceptions();
    renderSettings(); renderArchitecture(); renderSampleTip();
  }

  // ============ 事件绑定 ============
  function bind() {
    document.querySelectorAll('.nav-item').forEach(b => b.onclick = () => switchPage(b.dataset.page));

    $('btnPrevDay').onclick = () => { viewDay = addDays(viewDay, -1); renderToday(); };
    $('btnNextDay').onclick = () => { viewDay = addDays(viewDay, 1); renderToday(); };
    $('btnToday').onclick = () => { viewDay = today(); renderToday(); };
    $('btnToggleView').onclick = () => { viewWeek = !viewWeek; renderToday(); };
    $('btnExportIcs').onclick = exportIcs;
    $('btnExportPng').onclick = exportPng;
    $('btnNextDetail').onclick = showNextDetail;
    $('sideNextBtn').onclick = showNextDetail;

    $('fWeekday').innerHTML = WEEK_NAMES.slice(1).map((w, i) => '<option value="' + (i + 1) + '">' + w + '</option>').join('');
    const periodOpts = Array.from({ length: 11 }, (_, i) => '<option value="' + (i + 1) + '">第' + (i + 1) + '节</option>').join('');
    $('fPeriodStart').innerHTML = periodOpts; $('fPeriodEnd').innerHTML = periodOpts;
    $('fPeriodStart').value = 1; $('fPeriodEnd').value = 2;
    $('eTarget').innerHTML = '<option value="">不参照</option>' + WEEK_NAMES.slice(1).map((w, i) => '<option value="' + (i + 1) + '">' + w + '</option>').join('');
    $('eDate').value = fmtDate(today());
    $('fCampus').value = data.meta.campus || '成都校区';

    $('courseForm').onsubmit = (ev) => {
      ev.preventDefault();
      const name = $('fName').value.trim();
      const ps = Number($('fPeriodStart').value), pe = Number($('fPeriodEnd').value);
      if (!name) { toast('请填写课程名'); return; }
      if (pe < ps) { toast('结束节不能小于起始节'); return; }
      const c = {
        id: editingId || uid(), name, code: $('fCode').value.trim(), teacher: $('fTeacher').value.trim(),
        weekday: Number($('fWeekday').value), periodStart: ps, periodEnd: pe,
        location: $('fLocation').value.trim(), campus: $('fCampus').value.trim() || data.meta.campus,
        category: $('fCategory').value,
        startWeek: Number($('fStartWeek').value) || 1, endWeek: Number($('fEndWeek').value) || 16,
        parity: $('fParity').value, note: $('fNote').value.trim()
      };
      if (editingId) {
        const old = data.courses.find(x => x.id === editingId);
        if (old) Object.assign(c, { progress: old.progress, materials: old.materials, homework: old.homework });
        data.courses = data.courses.map(x => x.id === editingId ? c : x);
      } else data.courses.push(c);
      saveData(); clearCourseForm(); refreshAll(); toast(editingId ? '已保存修改' : '已新增课程');
      markOnboard(3);
    };
    $('btnClearForm').onclick = clearCourseForm;
    $('btnLoadSample').onclick = loadSample;
    $('btnClearAll').onclick = () => openModal({
      title: '清空全部数据', body: '将清空所有课程与例外日期，此操作不可撤销。建议先导出数据 JSON 备份。',
      buttons: [{ label: '取消' }, { label: '确认清空', primary: true, onClick: () => {
        data.courses = []; data.exceptions = []; saveData(); closeModal(); refreshAll(); toast('已清空');
        markOnboard(3);
      } }]
    });
    $('btnImportShot').onclick = () => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = () => { if (inp.files[0]) importScreenshot(inp.files[0]); };
      inp.click();
    };

    $('excForm').onsubmit = (ev) => {
      ev.preventDefault();
      const ds = $('eDate').value, kind = $('eKind').value, tw = Number($('eTarget').value) || null;
      if (!ds) return;
      if (kind === '补课' && !tw) { toast('补课需要选择参照星期'); return; }
      data.exceptions = data.exceptions.filter(x => x.date !== ds);
      data.exceptions.push({ date: ds, kind, targetWeekday: tw, note: $('eNote').value.trim() });
      saveData(); refreshAll(); toast('已保存例外日期');
    };

    const examples = [
      ['明天下午有啥课', 'ask'], ['本周几节机器学习', 'ask'], ['星期五有什么课', 'ask'],
      ['把机器学习进度更新到第三章', 'write'], ['操作系统下次带教材', 'write'], ['周三停课', 'write']
    ];
    $('aiExamples').innerHTML = examples.map(x =>
      '<button class="example-chip' + (x[1] === 'write' ? ' write' : '') + '" data-ex="' + esc(x[0]) +
      '" data-mode="' + x[1] + '"><span class="ex-kind">' + (x[1] === 'write' ? '改' : '问') + '</span>' +
      esc(x[0]) + '</button>').join('');
    $('aiExamples').querySelectorAll('.example-chip').forEach(b => b.onclick = () => {
      $('aiInput').value = b.dataset.ex;
      if (b.dataset.mode === 'write') $('btnWrite').click(); else $('btnAsk').click();
      markOnboard(2);
    });
    async function resolveQuery(text) {
      let cond = null, tag = '本地降级';
      if (aiEnabled()) {
        try { cond = await llmQuery(text); tag = 'AI'; }
        catch (e) { logAI(text, 'AI 解析失败（' + e.message + '），已降级为本地规则解析。', '降级'); }
      }
      if (!cond) {
        cond = parseQueryLocal(text);
        const c = findCourse(text); if (c) cond.course = c.name;
      }
      return { cond, tag };
    }
    $('btnAsk').onclick = async () => {
      const text = $('aiInput').value.trim(); if (!text) return;
      $('aiInput').value = '';
      const { cond, tag } = await resolveQuery(text);
      if (cond) logAI(text, answerQuery(cond), tag);
      markOnboard(2);
    };
    $('aiInput').onkeydown = (e) => { if (e.key === 'Enter') $('btnAsk').click(); };
    $('btnWrite').onclick = async () => {
      const text = $('aiInput').value.trim(); if (!text) return;
      $('aiInput').value = '';
      let action = null, tag = '本地降级';
      if (aiEnabled()) {
        try { action = await llmWrite(text); if (action) tag = 'AI'; }
        catch (e) { logAI(text, 'AI 解析失败（' + e.message + '），已降级为本地规则解析。', '降级'); }
      }
      if (!action) action = parseWriteLocal(text);
      if (!action) { logAI(text, '没能识别可写入的内容。可以试试：把机器学习进度更新到第三章 / 周三停课', tag); return; }
      openModal({ title: '确认写入', body: esc(action.display) + '<br><br>确认写入吗？',
        buttons: [{ label: '取消' }, { label: '确认写入', primary: true, onClick: () => {
          logAI(text, applyAction(action), tag); closeModal();
        } }] });
      markOnboard(2);
    };
    $('btnClearLog').onclick = () => { $('aiLog').innerHTML = ''; };

    $('ptCampus').onchange = () => { readPeriodInputs(); ptCampus = $('ptCampus').value; renderPeriodTable(); toast('已切换到 ' + ptCampus + ' 的作息时间表'); };
    $('btnPtCopy').onclick = () => {
      readPeriodInputs();
      const other = CAMPUSES.find(c => c !== ptCampus) || '什邡校区';
      data.settings.periodTimes[other] = getTimes(ptCampus).map(x => x.slice());
      toast('已把 ' + ptCampus + ' 作息复制到 ' + other);
    };
    $('settingsForm').onsubmit = (ev) => {
      ev.preventDefault();
      readPeriodInputs();
      Object.assign(data.meta, {
        className: $('mClass').value.trim(), major: $('mMajor').value.trim(),
        term: $('mTerm').value.trim(), credit: $('mCredit').value.trim(),
        people: $('mPeople').value.trim(), campus: $('mCampus').value.trim() || '成都校区'
      });
      Object.assign(data.settings, {
        semesterStart: $('sSemester').value, leadMinutes: Number($('sLead').value) || 15,
        maxWeeks: Number($('sWeeks').value) || 16, apiBase: $('sApiBase').value.trim(),
        apiKey: $('sApiKey').value.trim(), model: $('sModel').value.trim(),
        visionModel: $('sVisionModel').value.trim()
      });
      saveData(); refreshAll(); toast('设置与作息时间表已保存');
    };
    $('btnExportJson').onclick = () => {
      download('课表数据备份.json', JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
      toast('已导出数据备份');
    };
    $('btnImportJson').onclick = () => $('jsonFile').click();
    $('jsonFile').onchange = () => {
      const f = $('jsonFile').files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const d = JSON.parse(r.result);
          if (!d || !Array.isArray(d.courses)) throw new Error('文件格式不正确');
          const base = defaultData();
          data = {
            version: 2, meta: Object.assign(base.meta, d.meta || {}),
            settings: Object.assign(base.settings, d.settings || {}),
            courses: d.courses.map(c => normalizeCourse(c, (d.meta || {}).campus)),
            exceptions: Array.isArray(d.exceptions) ? d.exceptions : []
          };
          if (Array.isArray(data.settings.periodTimes)) {
            const arr = data.settings.periodTimes.slice();
            while (arr.length < 11) arr.push(REAL_PERIODS[arr.length] || ['00:00', '00:00']);
            data.settings.periodTimes = { '成都校区': arr.map(x => x.slice()), '什邡校区': arr.map(x => x.slice()) };
          }
          saveData(); refreshAll(); toast('数据已导入');
        } catch (e) { toast('导入失败：' + e.message); }
        $('jsonFile').value = '';
      };
      r.readAsText(f, 'utf-8');
    };

    $('btnGuide').onclick = openGuide;
    $('btnOnboardClose').onclick = () => {
      const st = getOnboard(); st.closed = true; setOnboard(st); renderOnboard();
      toast('引导已收起，随时可点右上角「使用指南」打开');
    };
    $('btnGoMine').onclick = goMine;
    document.querySelectorAll('.onboard-step').forEach(b => b.onclick = () => {
      const n = Number(b.dataset.step);
      if (n === 1) { switchPage('today'); markOnboard(1); toast('这就是今日视图：往下能看到课程表、下一节课和本周大节网格'); }
      else if (n === 2) {
        switchPage('ai'); markOnboard(2);
        $('aiInput').value = '明天下午有啥课'; $('btnAsk').click();
      } else { switchPage('courses'); markOnboard(3); goMine(); }
    });

    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-action]'); if (!b) return;
      const a = b.dataset.action;
      if (a === 'sample') { loadSample(); markOnboard(1); }
      else if (a === 'addcourse') { switchPage('courses'); $('fName').focus(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      else if (a === 'week') { viewWeek = true; renderToday(); }
      else if (a === 'today') { viewDay = today(); viewWeek = false; renderToday(); }
      else if (a === 'guide') openGuide();
    });

    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey && e.shiftKey && (e.key === 'T' || e.key === 't')) { e.preventDefault(); showNextDetail(); }
    });
    $('modal').addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  }

  function showNextDetail() {
    const n = nextCourse(new Date());
    if (!n) { openModal({ title: '下一节课', body: '近期没有课程安排。', buttons: [{ label: '关闭' }] }); return; }
    const c = n.course;
    const rows = [['课程', c.name], ['课程代码', c.code || '未填写'], ['教师', c.teacher || '未填写'],
      ['时间', n.date + ' ' + WEEK_NAMES[isoWeekday(parseDate(n.date))] + ' ' + slotLabel(c) + ' ' + n.start + '-' + n.end],
      ['地点', locationFull(c)], ['周次 / 单双周', weekLabel(c) + '（第 ' + n.week + ' 周）'],
      ['类别', c.category || '理论'], ['携带要求', c.materials || '无'],
      ['最新进度', c.progress || '无'], ['作业待办', c.homework || '无'], ['备注', c.note || '无']];
    openModal({ title: '下一节课', body: '<table class="grid">' + rows.map(r =>
      '<tr><th style="width:120px">' + r[0] + '</th><td>' + esc(r[1]) + '</td></tr>').join('') + '</table>',
      buttons: [{ label: '关闭' }] });
  }

  // ============ 启动 ============
  bind();
  refreshAll();
  renderOnboard();
  logAI('', '你好！我是课表助手，按真实班级课表结构工作（连堂大节、周次+单双周、校区教室）。\n\n' +
    '可以问：明天下午有啥课 / 本周几节机器学习 / 星期五有什么课\n' +
    '可以改：把机器学习进度更新到第三章 / 操作系统下次带教材 / 周三停课\n\n' +
    '直接点下面的示例句就能试；改动会先弹窗让你确认，不会悄悄改数据。', '使用提示');
  reminderTick();
  setInterval(reminderTick, 20000);
  try {
    if (window.Notification && Notification.permission === 'default') Notification.requestPermission();
  } catch (e) { /* 忽略 */ }
})();
