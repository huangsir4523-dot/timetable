(function () {
  'use strict';

  const S = Schedule;
  const store = TimetableStore;
  const $ = (selector, root = document) => root.querySelector(selector);
  const main = $('#main');
  const panel = $('#panel');
  const nav = $('#nav');
  const notice = $('#notice');
  const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const pages = { home: '首页', courses: '课程', changes: '变动', calendar: '假期', settings: '设置' };
  const blue = '#285bea';
  const uid = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(36)).join('-');
  const h = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  const el = (form, name) => form.elements.namedItem(name);
  const read = (form, name) => el(form, name).value.trim();
  const range = n => Array.from({ length: n }, (_, i) => i + 1);
  const monthDay = date => `${Number(date.slice(5, 7))} 月 ${Number(date.slice(-2))} 日`;
  const dateLabel = date => `${monthDay(date)} · ${days[S.weekday(date)]}`;
  const span = (a, b) => a === b ? `第 ${a} 节` : `第 ${a}–${b} 节`;
  const detail = (...items) => items.filter(Boolean).map(h).join(' · ');
  const courseById = id => data.courses.find(c => c.id === id);
  const errorBox = '<p class="error" role="alert" hidden></p>';

  let today = S.shanghaiDate();
  let selected = today;
  let data, ready, view, noticeTimer;

  function notify(message) {
    clearTimeout(noticeTimer);
    notice.textContent = message;
    notice.hidden = false;
    noticeTimer = setTimeout(() => { notice.hidden = true; }, 2500);
  }

  function showError(error, root) {
    let message;
    if (error instanceof S.InputError) message = error.message;
    else if (error.name === 'SecurityError') message = '无法访问本地存储，请允许此页面保存数据后重试。';
    else if (error.name === 'QuotaExceededError') message = '浏览器存储空间不足，更改未保存。';
    else if (error.name === 'NotReadableError' || error.name === 'NotFoundError') message = '无法读取备份文件，请重新选择。';
    else throw error;
    const box = $('.error', root);
    box.textContent = message;
    box.hidden = false;
    box.scrollIntoView({ block: 'nearest' });
  }

  function commit(next, message, destination = view) {
    store.save(next);
    data = next;
    ready = true;
    if (panel.open) panel.close();
    render(destination);
    notify(message);
  }

  function openPanel(title, html, wide = false) {
    notice.hidden = true;
    panel.className = wide ? 'wide' : '';
    panel.innerHTML = `<div class="panel-title"><h2 id="panel-title">${h(title)}</h2>
      <button type="button" class="close" data-action="close" aria-label="关闭">×</button></div>${html}`;
    if (!panel.open) panel.showModal();
    panel.scrollTop = 0;
    const field = $('[autofocus]', panel);
    if (field) field.focus({ preventScroll: true });
  }

  function buttons(label) {
    return `<div class="dialog-actions"><button type="button" data-action="close">取消</button>
      <button class="primary" type="submit">${label}</button></div>`;
  }

  function selectNumbers(name, label, n, value, fmt) {
    return `<label>${label}<select name="${name}">${range(n).map(i =>
      `<option value="${i}"${i === value ? ' selected' : ''}>${fmt(i)}</option>`).join('')}</select></label>`;
  }

  function periodFields(start = 1, end = 2) {
    const fmt = i => `第 ${i} 节`;
    const count = data.periods.length;
    return `${selectNumbers('startPeriod', '开始节', count, start, fmt)}
      ${selectNumbers('endPeriod', '结束节', count, Math.min(end, count), fmt)}`;
  }

  function periodRow({ idx, start, end }) {
    return `<div class="period-row"><strong>第 ${idx} 节</strong>
      <input type="time" name="start" aria-label="第 ${idx} 节开始时间" value="${start}" required>
      <span>至</span>
      <input type="time" name="end" aria-label="第 ${idx} 节结束时间" value="${end}" required></div>`;
  }

  function semesterFields() {
    const { name, startDate, totalWeeks } = data.semester;
    return `<div class="semester-fields">
      <label>学期名称<input name="name" value="${h(name)}" placeholder="如 2026 秋季学期" required></label>
      <label>第一周周一<input type="date" name="startDate" value="${startDate}" required></label>
      <label>学期总周数<input type="number" name="totalWeeks" min="1" max="9999" value="${totalWeeks}" required></label>
    </div>`;
  }

  function periodEditor() {
    const expanded = ready || window.matchMedia('(min-width: 768px)').matches;
    return `<details id="period-editor"${expanded ? ' open' : ''}>
      <summary class="subheading">
        <span class="period-title">节次作息</span>
        <span class="period-count">${data.periods.length} 节</span>
        <span class="period-toggle"><span class="chevron"></span></span>
      </summary>
      <div class="periods">${data.periods.map(periodRow).join('')}</div>
    </details>`;
  }

  const importButton = '<button type="button" data-action="import">导入备份</button>';
  const clearButton = '<button type="button" data-action="clear">清空所有数据</button>';

  function settings() {
    const intro = `<section class="card summary tomorrow welcome">
      <div class="day-heading"><div><h1>明天</h1><p>${dateLabel(S.addDays(today, 1))}</p></div></div>
      <div class="welcome-copy">
        <div><h2>创建你的课表</h2><p class="muted">先确认学期和节次，再添加课程。已有课表可以直接导入。</p></div>
        ${importButton}
      </div>
    </section>`;
    const backup = `<section class="card padded backup">
      <div><h2>数据备份</h2><p class="muted">课表只保存在当前浏览器。更换设备或清理缓存前，请先导出备份。</p></div>
      <div class="row">
        <button type="button" data-action="export">导出备份</button>${importButton}${clearButton}
      </div>
    </section>`;
    return `${ready ? '<h1>设置</h1>' : intro}
      <form id="settings-form" class="card padded stack">
        <h2>学期信息</h2>${semesterFields()}
        ${periodEditor()}${errorBox}
        <div class="form-actions">
          <div class="row controls">
            <button type="button" data-action="period-add">添加节次</button>
            <button type="button" data-action="period-remove">移除最后一节</button>
          </div>
          <button class="primary" type="submit">${ready ? '保存设置' : '保存并添加课程'}</button>
        </div>
      </form>${ready ? backup : ''}`;
  }

  async function restoreBackup(file) {
    try {
      const next = await store.importBackup(file);
      const summary = `“${next.semester.name}”包含 ${next.courses.length} 门课程、${next.overrides.length} 条变动和 ${next.calendarDays.length} 个特殊日期。`;
      if (!confirm(`${summary}\n导入将覆盖当前课表的全部数据，确定继续吗？`)) return;
      selected = today;
      commit(next, '课表已恢复', 'home');
      window.scrollTo(0, 0);
    } catch (error) {
      showError(error, main);
    }
  }

  function clearData() {
    if (!confirm('确定清空所有数据吗？学期、课程、变动和假期都将删除，清空后只能从备份恢复。')) return;
    store.clear();
    data = store.initial(today);
    ready = false;
    selected = today;
    render('home');
    window.scrollTo(0, 0);
    notify('课表已清空');
  }

  function saveSettings(form) {
    const semester = { name: read(form, 'name'), startDate: read(form, 'startDate'),
      totalWeeks: Number(read(form, 'totalWeeks')) };
    const periods = [...form.querySelectorAll('.period-row')].map((row, i) => ({
      idx: i + 1, start: $('[name=start]', row).value, end: $('[name=end]', row).value
    }));
    const first = !ready;
    commit({ ...data, semester, periods }, '学期与节次已保存', first ? 'courses' : 'settings');
    if (first) {
      window.scrollTo(0, 0);
      editCourse();
    }
  }

  function courses() {
    const list = data.courses.map(course => {
      const slots = data.slots.filter(s => s.courseId === course.id).sort((a, b) =>
        a.weekday - b.weekday || a.startPeriod - b.startPeriod);
      return `<article class="course-line">
        <div class="accent" style="--course:${course.color}"><h2>${h(course.name)}</h2>
          <p>${detail(course.teacher, course.location)}</p></div>
        <div class="slot-list">${slots.length ? slots.map(s =>
          `<p>${detail(days[s.weekday], span(s.startPeriod, s.endPeriod), S.formatWeeks(s.weeks) + '周', s.location)}</p>`
        ).join('') : '<span class="muted">暂无上课安排</span>'}</div>
        <div class="row"><button data-action="course" data-id="${h(course.id)}">编辑</button>
        <button class="subtle" data-action="course-delete" data-id="${h(course.id)}">删除</button></div>
      </article>`;
    }).join('');
    return `<div class="heading"><h1>课程</h1><button class="primary" data-action="course">添加课程</button></div>
      <div class="card">${list || '<div class="empty"><h2>还没有课程</h2><p>添加课程，填写上课时间和周次。</p></div>'}</div>`;
  }

  function slotEditor(slot) {
    const s = slot || { id: uid(), weekday: S.weekday(S.addDays(today, 1)), startPeriod: 1, endPeriod: 2 };
    const weeks = s.weeks ? S.formatWeeks(s.weeks) : (data.semester.totalWeeks === 1 ? '1' : '1-' + data.semester.totalWeeks);
    return `<fieldset data-id="${h(s.id)}">
      <div class="three">${selectNumbers('weekday', '星期', 7, s.weekday, d => days[d])}
        ${periodFields(s.startPeriod, s.endPeriod)}</div>
      <div class="two">
        <label>上课周次<input name="weeks" value="${h(weeks)}" required></label>
        <label>本安排地点<input name="slotLocation" value="${h(s.location)}" placeholder="沿用默认地点"></label>
      </div>
      <button type="button" class="link remove" data-action="slot-remove">移除此安排</button>
    </fieldset>`;
  }

  function editCourse(id) {
    const c = courseById(id) || { color: blue };
    const slots = id ? data.slots.filter(s => s.courseId === id) : [null];
    openPanel(id ? '编辑课程' : '添加课程', `<form id="course-form" data-id="${h(id)}" class="stack">
      <div class="name-row">
        <label>课程名称<input name="name" value="${h(c.name)}" placeholder="如 高等数学" required autofocus></label>
        <label>颜色<input type="color" name="color" value="${c.color}"></label>
      </div>
      <div class="two"><label>授课教师<input name="teacher" value="${h(c.teacher)}" placeholder="选填"></label>
        <label>默认地点<input name="location" value="${h(c.location)}" placeholder="如 教学楼 A201"></label></div>
      <label>备注<textarea name="note" rows="2" placeholder="选填">${h(c.note)}</textarea></label>
      <div>
        <div class="split"><h3>上课安排</h3><button type="button" class="link" data-action="slot-add">添加安排</button></div>
        <p class="muted">周次示例　1-16、1-16单、1-16双、1,3,5-8</p>
        <div id="slots">${slots.map(slotEditor).join('')}</div>
      </div>
      ${errorBox}${buttons('保存课程')}</form>`, true);
  }

  function saveCourse(form) {
    const id = form.dataset.id || uid();
    const course = { id, name: read(form, 'name'), teacher: read(form, 'teacher'),
      location: read(form, 'location'), note: read(form, 'note'), color: read(form, 'color') };
    const courses = form.dataset.id ? data.courses.map(c => c.id === id ? course : c) : [...data.courses, course];
    const updated = [...form.querySelectorAll('fieldset')].map((row, i) => {
      const first = Number(read(row, 'startPeriod'));
      const last = Number(read(row, 'endPeriod'));
      S.check(first <= last, `第 ${i + 1} 条安排的结束节不能早于开始节。`);
      const weeks = S.parseWeeks(read(row, 'weeks'));
      S.check(weeks.at(-1) <= data.semester.totalWeeks, `第 ${i + 1} 条安排超出了学期的 ${data.semester.totalWeeks} 周。`);
      return { id: row.dataset.id, courseId: id, weekday: Number(read(row, 'weekday')),
        startPeriod: first, endPeriod: last, weeks, location: read(row, 'slotLocation') };
    });
    const slots = [...data.slots.filter(s => s.courseId !== id), ...updated];
    const overrides = data.overrides.filter(o => !o.slotId || slots.some(s => s.id === o.slotId));
    if (overrides.length < data.overrides.length && !confirm('移除上课安排也将删除相关变动，确定保存吗？')) return;
    const first = !data.courses.length;
    commit({ ...data, courses, slots, overrides }, '课程已保存', first ? 'home' : view);
  }

  function deleteCourse(id) {
    const c = courseById(id);
    if (!confirm(`确定删除“${c.name}”吗？相关上课安排和变动记录也会删除。`)) return;
    const ids = data.slots.filter(s => s.courseId === id).map(s => s.id);
    commit({ ...data, courses: data.courses.filter(c => c.id !== id),
      slots: data.slots.filter(s => s.courseId !== id),
      overrides: data.overrides.filter(o => o.courseId !== id && !ids.includes(o.slotId))
    }, '课程已删除');
  }

  const formatWeek = info => info.inSemester ? `第 ${info.week} 周` : '学期外';
  const shortDate = date => `${Number(date.slice(5, 7))}/${Number(date.slice(-2))}`;
  const lookupDay = date => S.getClassesForDate(date, data);

  function lessonButton(c, date, index, grid = false, stacked = false) {
    const period = span(c.startPeriod, c.endPeriod);
    const time = c.startTime + '–' + c.endTime;
    const movement = c.changeType === 'move' && !grid ?
      `<span class="move-info">${c.inactive ? '已调至' : '调自'} ${shortDate(c.otherDate)}</span>` : '';
    const subject = `<span class="subject"><strong>${h(c.name)}</strong>${lessonTags(c)}</span>${movement}`;
    const place = c.location || '地点待定';
    const content = grid ? `${subject}<span>${h(place)}</span>${stacked ? `<span>${period}</span>` : ''}` :
      `<span class="lesson-time"><b>${time}</b><span>${period}</span></span>
        <span class="accent">${subject}</span>
        <span class="lesson-place">${h(place)}</span>
        <span class="lesson-teacher">${h(c.teacher)}</span><span class="chevron" aria-hidden="true"></span>`;
    return `<button class="lesson ${c.inactive ? 'inactive' : ''} ${grid ? 'cell-lesson accent' : 'agenda-lesson'}" style="--course:${c.color}"
      data-action="lesson" data-date="${date}" data-index="${index}">${content}</button>`;
  }

  const makeupText = day => `按第 ${day.makeupWeek} 周${days[day.makeupWeekday]}上课`;

  function agenda(day, title = '当天') {
    if (day.type === 'holiday' || (day.type === 'outside' && !day.classes.length)) {
      return `<div class="free">${h(day.label)} · ${title}没有课</div>`;
    }
    const info = day.type === 'makeup' ? `<p class="mapping">${detail(day.label, makeupText(day))}</p>` : '';
    const empty = day.classes.some(c => !c.inactive) ? '' : `<div class="free">${title}没有课</div>`;
    return `<div class="lesson-list">${info}${empty}${day.classes.map((c, i) => lessonButton(c, day.date, i)).join('')}</div>`;
  }

  function summary(day, tomorrow) {
    const title = tomorrow ? '明天' : '今天';
    const count = day.classes.filter(c => !c.inactive).length;
    const heading = tomorrow ? 'h1' : 'h2';
    return `<section class="card summary ${tomorrow ? 'tomorrow' : 'today'}" aria-label="${title}的课">
      <div class="day-heading">
        <div><${heading}>${title}</${heading}><p>${dateLabel(day.date)}</p></div>
        <span class="day-stats">${formatWeek(day)}${count ? ` · ${count} 堂课` : ''}</span>
      </div>
      ${agenda(day, title)}
    </section>`;
  }

  // 时间有交叉的课程共用一个跨行单元格，避免后面的课程被前面的课程遮挡。
  function groupLessons(day) {
    const groups = [];
    day.classes.forEach((item, index) => {
      let group = groups.at(-1);
      if (!group || item.startPeriod > group.end) {
        group = { start: item.startPeriod, end: item.endPeriod, items: [] };
        groups.push(group);
      }
      group.end = Math.max(group.end, item.endPeriod);
      group.items.push({ item, index });
    });
    return groups;
  }

  function weekGrid(week) {
    const groups = week.map(groupLessons);
    const header = week.map(day => `<th scope="col"${day.date === today ? ' class="current"' : ''}>
      ${days[day.weekday]} <span>${shortDate(day.date)}</span>
      ${day.type === 'holiday' || day.type === 'makeup' ? `<b class="special">${h(day.label)}</b>` : ''}</th>`).join('');
    const rows = data.periods.map(p => {
      const cells = week.map((day, i) => {
        const group = groups[i].find(g => g.start <= p.idx && p.idx <= g.end);
        if (!group) return `<td${day.date === today ? ' class="current"' : ''}></td>`;
        if (group.start !== p.idx) return '';
        return `<td rowspan="${group.end - group.start + 1}">${group.items.map(({ item, index }) =>
          lessonButton(item, day.date, index, true, group.items.length > 1)).join('')}</td>`;
      }).join('');
      return `<tr><th scope="row">第 ${p.idx} 节<span>${p.start}</span></th>${cells}</tr>`;
    }).join('');
    return `<table class="week-grid" aria-label="一周课程"><thead><tr><th scope="col">节次</th>${header}</tr></thead>
      <tbody>${rows}</tbody></table>`;
  }

  function dayView(week, day) {
    return `<div class="day-view">
      <div class="date-strip">${week.map(d =>
        `<button data-action="date" data-date="${d.date}" aria-label="${dateLabel(d.date)}"
          aria-pressed="${d.date === selected}"${d.date === today ? ' aria-current="date"' : ''}>
          <span>${days[d.weekday]}</span><b>${Number(d.date.slice(-2))}</b></button>`
      ).join('')}</div>
      <div class="daily-heading">
        <button class="step" data-action="day-prev" aria-label="前一天"><span class="chevron"></span></button>
        <strong>${dateLabel(day.date)}</strong>
        <button class="step" data-action="day-next" aria-label="后一天"><span class="chevron"></span></button>
      </div>
      ${agenda(day)}
    </div>`;
  }

  function timetable() {
    const start = S.addDays(selected, 1 - S.weekday(selected));
    const week = range(7).map(i => lookupDay(S.addDays(start, i - 1)));
    const day = week[S.weekday(selected) - 1];
    return `<div class="week-top">
      <div class="week-info"><h2>${formatWeek(day)}</h2>
        <p>${detail(data.semester.name, shortDate(start) + ' – ' + shortDate(week[6].date))}</p>
      </div>
      <div class="week-controls">
        <button data-action="week-prev">上一周</button>
        <button data-action="week-reset">回到本周</button>
        <button data-action="week-next">下一周</button>
      </div>
    </div>${weekGrid(week)}${dayView(week, day)}`;
  }

  function home() {
    return summary(lookupDay(S.addDays(today, 1)), true) + summary(lookupDay(today), false) +
      `<section id="timetable" class="card" aria-label="课表">${timetable()}</section>`;
  }

  function selectDate(date) {
    selected = date;
    $('#timetable').innerHTML = timetable();
  }

  const findChange = id => data.overrides.find(o => o.id === id);
  const slotById = id => data.slots.find(s => s.id === id);
  const changeNames = { add: '临时加课', modify: '本次调整', cancel: '本次停课', move: '本次调课' };

  function badge(label, tone = '') {
    return `<span class="badge ${tone}">${h(label)}</span>`;
  }

  function lessonTags(c) {
    switch (c.changeType) {
      case 'cancel': return badge('停课', 'off');
      case 'modify': return (c.changes?.length ? c.changes : ['调整']).map(t => badge(t)).join('');
      case 'add': return badge('临时', 'on');
      case 'move': return c.direction === 'in' ? badge('调入', 'on') : badge('调课');
      default: return '';
    }
  }

  function describeChange(o) {
    const s = slotById(o.slotId);
    const before = s ? span(s.startPeriod, s.endPeriod) : '';
    const after = span(o.newStartPeriod ?? s?.startPeriod, o.newEndPeriod ?? s?.endPeriod);
    const where = [o.newLocation, o.newTeacher];
    if (o.type === 'move') return detail(`${before} 调至 ${o.newDate} ${after}`, ...where);
    if (o.type === 'modify') return detail(before === after ? before : `${before} 改为 ${after}`, ...where);
    if (o.type === 'cancel') return before;
    return detail(after, ...where);
  }

  function changes() {
    const list = [...data.overrides].reverse().sort((a, b) => b.date.localeCompare(a.date)).map(o => {
      const slot = slotById(o.slotId);
      const c = courseById(o.courseId || slot?.courseId);
      const day = S.dayInfo(o.date, data);
      const target = o.type === 'move' ? S.dayInfo(o.newDate, data) : day;
      const inactive = slot && !S.matches(slot, day);
      const status = inactive ? '当前课表未安排该次课，变动暂不生效。'
        : target.type === 'holiday' ? `“${target.label}”当天不显示课程。` : '';
      return `<article class="record">
        <div class="record-date">${o.date}<span>${days[S.weekday(o.date)]}</span></div>
        <div class="accent" style="--course:${c?.color || blue}">
          <h3 class="subject">${h(c?.name || o.name)} ${lessonTags({ changeType: o.type })}</h3>
          <p>${describeChange(o)}</p>${o.reason ? `<p>${h(o.reason)}</p>` : ''}
          ${status ? `<p>${h(status)}</p>` : ''}
        </div>
        <button data-action="undo" data-id="${h(o.id)}">撤销</button>
      </article>`;
    }).join('');
    return `<div class="heading"><h1>变动记录</h1><button class="primary" data-action="add">临时加课</button></div>
      <div class="card">${list || '<div class="empty"><h2>暂无变动</h2><p>在首页点开一堂课，就能停课、调课或修改上课信息。</p></div>'}</div>`;
  }

  function showLesson(date, index) {
    const c = lookupDay(date).classes[index];
    const o = findChange(c.overrideId);
    const args = `data-id="${h(o?.id)}" data-slot="${h(c.slotId)}" data-date="${o?.date || date}"`;
    const edit = c.courseId ? `<button data-action="course" data-id="${h(c.courseId)}">编辑课程信息</button>` : '';
    const actions = c.changeType === 'add' ? `<button data-action="change" data-type="add" ${args}>编辑临时加课</button>` : `
      <button data-action="change" data-type="cancel" ${args}>本次停课</button>
      <button data-action="change" data-type="move" ${args}>本次调课</button>
      <button data-action="change" data-type="modify" ${args}>本次改教室、教师或节次</button>`;
    openPanel(c.name, `<div class="stack">
      <div class="accent lesson-info" style="--course:${c.color}">
        <div class="subject"><strong>${detail(dateLabel(date), span(c.startPeriod, c.endPeriod))}</strong>${lessonTags(c)}</div>
        <p>${detail(c.startTime + '–' + c.endTime, c.location, c.teacher)}</p>
        ${o?.type === 'move' ? `<p>${o.date} ${describeChange(o)}</p>` : ''}
        ${c.reason ? `<p>${h(c.reason)}</p>` : ''}
        ${c.note ? `<p class="note">${h(c.note)}</p>` : ''}
      </div>
      <div class="action-list">${edit}${actions}
        ${o ? `<button class="undo" data-action="undo" data-id="${h(o.id)}">撤销本次变动</button>` : ''}
      </div>${errorBox}
    </div>`);
  }

  function addCourseFields(o) {
    return `<label>课程<select name="courseId"><option value="">填写临时课程名</option>
        ${data.courses.map(c => `<option value="${h(c.id)}"${o.courseId === c.id ? ' selected' : ''}>${h(c.name)}</option>`).join('')}
      </select></label>
      <label id="custom-name"${o.courseId ? ' hidden' : ''}>课程名称
        <input name="customName" value="${h(o.name)}" placeholder="如 实验补课"${o.courseId ? '' : ' required'}>
      </label>`;
  }

  function changeEditor(type, slotId, date, id) {
    const o = findChange(id) || {};
    const slot = slotById(slotId);
    const base = S.baseLesson(courseById(slot?.courseId || o.courseId), slot);
    const add = type === 'add';
    if (o.type === 'move' && type === 'modify') type = 'move';
    const dateInput = add || type === 'move' ? `<label>${add ? '加课日期' : '调至日期'}
      <input type="date" name="target" required value="${add ? date : o.newDate || S.addDays(date, 1)}"></label>` : '';
    const info = add ? addCourseFields(o) : `<div class="accent" style="--course:${base.color}">
      <h3>${h(base.name)}</h3><p>${detail(dateLabel(date), span(base.startPeriod, base.endPeriod), base.location, base.teacher)}</p></div>`;
    const fields = type === 'cancel' ? '' : `${dateInput}
      <div class="two time-fields">${periodFields(o.newStartPeriod ?? base.startPeriod, o.newEndPeriod ?? base.endPeriod)}</div>
      <div class="two">
        <label>上课地点<input name="location" value="${h(o.newLocation ?? base.location)}" placeholder="选填"></label>
        <label>授课教师<input name="teacher" value="${h(o.newTeacher ?? base.teacher)}" placeholder="选填"></label>
      </div>`;
    openPanel(changeNames[type], `<form id="change-form" class="stack" data-id="${h(o.id)}" data-slot="${h(slotId)}"
        data-type="${type}" data-date="${date}">
        ${info}${fields}
        <label>变动原因<input name="reason" value="${h(o.reason)}" placeholder="选填"></label>
        ${o.id ? '<p class="muted">保存后将替换这堂课已有的变动。</p>' : ''}
        ${errorBox}${buttons(type === 'cancel' ? '确认停课' : '保存变动')}
      </form>`);
  }

  function saveChange(form) {
    const { id, slot, type, date } = form.dataset;
    const o = { id: id || uid(), type, date, reason: read(form, 'reason') };
    const s = slotById(slot);
    if (type === 'add' || type === 'move') {
      const target = read(form, 'target');
      if (type === 'move') {
        S.check(target !== date, '调课日期应与原日期不同。同一天换节次可在“本次改教室、教师或节次”中操作。');
        o.newDate = target;
      } else {
        o.date = target;
        const courseId = read(form, 'courseId');
        if (courseId) o.courseId = courseId;
        else {
          o.name = read(form, 'customName');
          S.check(o.name, '请填写临时课程名称。');
        }
      }
    }
    if (s) o.slotId = s.id;
    if (type !== 'cancel') {
      const base = S.baseLesson(courseById(s?.courseId || o.courseId), s);
      const start = Number(read(form, 'startPeriod'));
      const end = Number(read(form, 'endPeriod'));
      S.check(start <= end, '结束节不能早于开始节。');
      if (type !== 'modify' || start !== base.startPeriod || end !== base.endPeriod) {
        o.newStartPeriod = start;
        o.newEndPeriod = end;
      }
      const location = read(form, 'location');
      const teacher = read(form, 'teacher');
      if (location !== base.location) o.newLocation = location;
      if (teacher !== base.teacher) o.newTeacher = teacher;
      S.check(type !== 'modify' || o.newStartPeriod || 'newTeacher' in o || 'newLocation' in o,
        '请修改本次上课的地点、教师或节次。');
    }
    const warning = S.getTargetWarning(o, data);
    if (warning && !confirm(`${warning}\n确定保存这次${type === 'move' ? '调课' : '加课'}吗？`)) return;
    const overrides = [...data.overrides.filter(x => x.id !== id), o];
    commit({ ...data, overrides }, '变动已保存');
  }

  function undo(id) {
    const o = findChange(id);
    const msg = o.type === 'add' ? '确定撤销这次临时加课吗？' : '确定撤销本次变动，恢复原上课安排吗？';
    if (confirm(msg)) commit({ ...data, overrides: data.overrides.filter(x => x.id !== id) }, '变动已撤销');
  }

  function calendar() {
    const list = [...data.calendarDays].sort((a, b) => a.date.localeCompare(b.date)).map(day => `
      <article class="record">
        <div class="record-date">${day.date}<span>${days[S.weekday(day.date)]}</span></div>
        <div><h3>${h(day.name)}</h3><p class="muted">${day.type === 'holiday' ? '节假日 · 全天无课' : makeupText(day)}</p></div>
        <button data-action="calendar-remove" data-date="${day.date}">删除</button>
      </article>`).join('');
    return `<div class="heading"><h1>假期与调休</h1><div class="row">
      <button data-action="makeup">添加调休补课</button>
      <button class="primary" data-action="holiday">添加节假日</button>
    </div></div>
    <div class="card">${list || '<div class="empty"><h2>暂无假期或调休</h2><p>节假日全天无课，调休补课日使用指定周次和星期的课表。</p></div>'}</div>`;
  }

  function calendarEditor(type) {
    const makeup = type === 'makeup';
    const date = S.addDays(today, 1);
    const week = Math.max(1, Math.min(data.semester.totalWeeks, S.getWeekInfo(date, data.semester).week));
    openPanel(makeup ? '添加调休补课' : '添加节假日', `<form id="calendar-form" class="stack" data-type="${type}">
      <label>名称<input name="name" value="${makeup ? '调休补课' : ''}" placeholder="如 国庆假期" required autofocus></label>
      <label>${makeup ? '补课日期' : '开始日期'}<input type="date" name="date" value="${date}" required></label>
      ${makeup ? `<div class="two time-fields">
        <label>按第几周上课<input type="number" min="1" max="${data.semester.totalWeeks}" name="week" value="${week}" required></label>
        ${selectNumbers('weekday', '按星期几上课', 7, 1, i => days[i])}
        </div>` : `<label>结束日期（单日可留空）<input type="date" name="endDate"></label>`}
      ${errorBox}${buttons('保存')}
    </form>`);
  }

  function saveCalendar(form) {
    const type = form.dataset.type;
    const name = read(form, 'name');
    const date = read(form, 'date');
    const calendarDays = [...data.calendarDays];
    if (type === 'makeup') {
      calendarDays.push({ date, type, name, makeupWeek: Number(read(form, 'week')), makeupWeekday: Number(read(form, 'weekday')) });
    } else {
      const end = read(form, 'endDate') || date;
      const length = S.dayNumber(end) - S.dayNumber(date) + 1;
      S.check(length > 0, '结束日期不能早于开始日期。');
      S.check(length <= 3660, '假期范围超过十年，请核对年份。');
      for (let i = 0; i < length; i++) calendarDays.push({ date: S.addDays(date, i), type, name });
    }
    commit({ ...data, calendarDays }, type === 'makeup' ? '补课日已保存' : '假期已保存');
  }

  function deleteDay(date) {
    if (confirm(`确定删除 ${date} 的假期或调休安排吗？`)) {
      commit({ ...data, calendarDays: data.calendarDays.filter(d => d.date !== date) }, '日期安排已删除');
    }
  }

  function render(next = view) {
    view = next;
    $('#date').dateTime = today;
    $('#date').textContent = dateLabel(today);
    document.title = ready ? pages[view] + ' · 我的课表' : '创建课表 · 我的课表';
    nav.hidden = !ready;
    nav.innerHTML = Object.entries(pages).map(([key, label]) =>
      `<button data-page="${key}"${key === view ? ' aria-current="page"' : ''}>${label}</button>`).join('');
    main.innerHTML = errorBox + (ready ? ({ home, courses, changes, calendar, settings })[view]() : settings());
  }

  function act(button) {
    const { page, action, id } = button.dataset;
    if (page) {
      render(ready ? page : 'settings');
      window.scrollTo(0, 0);
      return;
    }
    switch (action) {
      case 'close': panel.close(); break;
      case 'export': store.exportBackup(data); break;
      case 'import': $('#backup-file').click(); break;
      case 'clear': clearData(); break;
      case 'reload': window.location.reload(); break;
      case 'week-prev': selectDate(S.addDays(selected, -7)); break;
      case 'week-next': selectDate(S.addDays(selected, 7)); break;
      case 'week-reset': selectDate(today); break;
      case 'day-prev': selectDate(S.addDays(selected, -1)); break;
      case 'day-next': selectDate(S.addDays(selected, 1)); break;
      case 'date': selectDate(button.dataset.date); break;
      case 'lesson': showLesson(button.dataset.date, Number(button.dataset.index)); break;
      case 'course': editCourse(id); break;
      case 'add': changeEditor('add', '', S.addDays(today, 1), ''); break;
      case 'change': changeEditor(button.dataset.type, button.dataset.slot, button.dataset.date, id); break;
      case 'undo': undo(id); break;
      case 'makeup':
      case 'holiday': calendarEditor(action); break;
      case 'calendar-remove': deleteDay(button.dataset.date); break;
      case 'course-delete': deleteCourse(id); break;
      case 'slot-remove': button.closest('fieldset').remove(); break;
      case 'slot-add':
        $('#slots').insertAdjacentHTML('beforeend', slotEditor());
        $('#slots').lastElementChild.scrollIntoView({ block: 'nearest' });
        break;
      case 'period-add': {
        const list = $('.periods');
        list.insertAdjacentHTML('beforeend', periodRow({ idx: list.children.length + 1, start: '', end: '' }));
        $('.period-count').textContent = list.children.length + ' 节';
        $('input', list.lastElementChild).focus();
        break;
      }
      case 'period-remove': {
        const list = $('.periods');
        if (list.children.length > 1) list.lastElementChild.remove();
        $('.period-count').textContent = list.children.length + ' 节';
        break;
      }
    }
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('button[data-action], button[data-page]');
    if (!button) return;
    try {
      act(button);
    } catch (error) {
      showError(error, panel.open ? panel : main);
    }
  });

  $('#backup-file').addEventListener('change', event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) restoreBackup(file);
  });

  panel.addEventListener('close', () => {
    if (!panel.open) panel.replaceChildren();
  });

  panel.addEventListener('change', event => {
    if (event.target.name !== 'courseId') return;
    const form = event.target.form;
    const c = courseById(event.target.value);
    $('#custom-name').hidden = Boolean(c);
    el(form, 'customName').required = !c;
    el(form, 'location').value = c?.location || '';
    el(form, 'teacher').value = c?.teacher || '';
  });

  main.addEventListener('invalid', event => {
    if (event.target.type === 'time') $('#period-editor').open = true;
  }, true);

  document.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    try {
      if (form.id === 'settings-form') saveSettings(form);
      if (form.id === 'course-form') saveCourse(form);
      if (form.id === 'change-form') saveChange(form);
      if (form.id === 'calendar-form') saveCalendar(form);
    } catch (error) {
      if (form.id === 'settings-form' && /节|作息/.test(error.message)) $('#period-editor').open = true;
      showError(error, form);
    }
  });

  let touch;
  main.addEventListener('touchstart', event => {
    touch = event.target.closest('.day-view') && event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  main.addEventListener('touchend', event => {
    if (!touch || event.touches.length) return;
    const dx = event.changedTouches[0].clientX - touch.clientX;
    const dy = event.changedTouches[0].clientY - touch.clientY;
    touch = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      selectDate(S.addDays(selected, dx < 0 ? 1 : -1));
    }
  }, { passive: true });

  function refreshDay() {
    const now = S.shanghaiDate();
    if (today === now) return;
    if (selected === today) selected = now;
    today = now;
    $('#date').dateTime = today;
    $('#date').textContent = dateLabel(today);
    if (view === 'home' && ready) render();
    if (!ready && $('.welcome p')) $('.welcome p').textContent = dateLabel(S.addDays(today, 1));
  }
  document.addEventListener('visibilitychange', refreshDay);
  window.addEventListener('focus', refreshDay);
  setInterval(refreshDay, 30000);

  try {
    const saved = store.load();
    ready = Boolean(saved);
    data = saved || store.initial(today);
    render('home');
  } catch (error) {
    const recovery = error.name === 'SecurityError' ? '<button data-action="reload">重新加载</button>' :
      `<p>原数据未被覆盖。请选择有效备份导入，或清空数据重新设置。</p>
        <div class="row">${importButton}${clearButton}</div>`;
    main.innerHTML = `<div class="card padded stack"><h1>无法读取课表</h1>${errorBox}${recovery}</div>`;
    showError(error, main);
  }
})();
