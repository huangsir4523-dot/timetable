(function () {
  'use strict';

  const { check, weekday, addDays, InputError } = Schedule;
  const KEY = 'timetable_data_v1';

  function initial(today) {
    const starts = ['08:00', '08:55', '10:00', '10:55', '13:30', '14:25',
      '15:30', '16:25', '18:30', '19:25', '20:20', '21:15'];
    const periods = starts.map((start, i) => {
      const [hour, min] = start.split(':').map(Number);
      const end = new Date((hour * 60 + min + 45) * 60000).toISOString().slice(11, 16);
      return { idx: i + 1, start, end };
    });
    const semester = { name: '新学期', startDate: addDays(today, 1 - weekday(today)), totalWeeks: 18 };
    return { version: 1, semester, periods, courses: [], slots: [], overrides: [], calendarDays: [] };
  }

  const integer = (n, max) => Number.isInteger(n) && n >= 1 && n <= max;
  const filled = v => typeof v === 'string' && Boolean(v.trim());
  const isTime = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  const isRow = v => v && typeof v === 'object' && !Array.isArray(v);

  function validate(data) {
    check(isRow(data) && data.version === 1, '无法识别数据版本，请使用本网站导出的备份。');
    for (const key of ['periods', 'courses', 'slots', 'overrides', 'calendarDays']) {
      check(Array.isArray(data[key]) && data[key].every(isRow), `数据缺少有效的 ${key} 列表。`);
    }
    const { semester, periods, courses, slots, overrides } = data;
    check(isRow(semester) && filled(semester.name), '请填写学期名称。');
    check(weekday(semester.startDate) === 1, '第一周的起始日期必须是周一。');
    check(integer(semester.totalWeeks, 9999), '学期总周数须为正整数。');
    addDays(semester.startDate, semester.totalWeeks * 7 - 1);
    check(periods.length, '至少保留一个节次。');
    periods.forEach(({ idx, start, end }, i) => {
      check(idx === i + 1 && isTime(start) && isTime(end) && start < end, `第 ${i + 1} 节的结束时间须晚于开始时间。`);
      check(!i || start >= periods[i - 1].end, `第 ${idx} 节与前一节时间重叠或顺序有误。`);
    });
    for (const rows of [courses, slots, overrides]) {
      check(rows.every(row => filled(row.id)) && new Set(rows.map(row => row.id)).size === rows.length,
        '课程、安排或变动的编号缺失或重复。');
    }
    const names = new Map(courses.map(course => [course.id, course.name]));
    for (const c of courses) {
      check(filled(c.name), '请填写课程名称。');
      check([c.teacher, c.location, c.note].every(v => typeof v === 'string'), '教师、地点和备注须为文字。');
      check(typeof c.color === 'string' && /^#[a-f\d]{6}$/i.test(c.color), '请使用有效的课程颜色。');
    }
    for (const s of slots) {
      const name = names.get(s.courseId);
      check(name && integer(s.weekday, 7) && (s.location === undefined || typeof s.location === 'string'),
        '上课安排的课程、星期或地点无效。');
      check(integer(s.startPeriod, periods.length) && integer(s.endPeriod, periods.length) && s.startPeriod <= s.endPeriod,
        `“${name}”的节次超出作息表，或结束节早于开始节。`);
      check(Array.isArray(s.weeks) && s.weeks.length && s.weeks.every(w => integer(w, semester.totalWeeks)),
        `“${name}”的周次须在第 1 至 ${semester.totalWeeks} 周内。`);
    }
    const dates = new Set();
    for (const day of data.calendarDays) {
      Schedule.dayNumber(day.date);
      check(!dates.has(day.date), `${day.date} 已有假期或调休，请先删除原记录。`);
      dates.add(day.date);
      check(['holiday', 'makeup'].includes(day.type) && filled(day.name), '假期或调休类型、名称无效。');
      if (day.type === 'makeup') {
        check(integer(day.makeupWeek, semester.totalWeeks) && integer(day.makeupWeekday, 7),
          `${day.date} 的补课周次或星期不在课表范围内。`);
      }
    }
    const bySlot = new Map(slots.map(s => [s.id, s]));
    const changed = new Set();
    for (const o of overrides) {
      Schedule.dayNumber(o.date);
      check(['cancel', 'modify', 'move', 'add'].includes(o.type), '未知的课程变动类型。');
      for (const key of ['reason', 'name', 'newLocation', 'newTeacher']) {
        check(o[key] === undefined || typeof o[key] === 'string', '变动说明、名称、地点和教师须为文字。');
      }
      const slot = bySlot.get(o.slotId);
      if (o.type === 'add') {
        check(!o.slotId && (o.courseId === undefined ? filled(o.name) : names.has(o.courseId)),
          '临时加课需要选择已有课程或填写课程名称。');
      } else {
        check(slot && (o.courseId === undefined || o.courseId === slot.courseId), '课程变动找不到对应的上课安排。');
        const key = o.date + '|' + o.slotId;
        check(!changed.has(key), `${o.date} 的同一上课安排有重复变动。`);
        changed.add(key);
      }
      if (o.type === 'move' || o.newDate !== undefined) Schedule.dayNumber(o.newDate);
      for (const n of [o.newStartPeriod, o.newEndPeriod]) {
        check(n === undefined || integer(n, periods.length), `${o.date} 的变动节次超出作息表。`);
      }
      const start = o.newStartPeriod ?? slot?.startPeriod;
      const end = o.newEndPeriod ?? slot?.endPeriod;
      check(integer(start, periods.length) && integer(end, periods.length) && start <= end,
        `${o.date} 的变动节次无效，请核对节次作息。`);
    }
    return data;
  }

  function parseBackup(raw, source) {
    try {
      return validate(JSON.parse(raw.replace(/^\uFEFF/, '')));
    } catch (error) {
      if (error instanceof SyntaxError) throw new InputError(`${source}不是有效的 JSON 课表。`);
      throw error;
    }
  }

  function load() {
    const raw = localStorage.getItem(KEY);
    return raw === null ? null : parseBackup(raw, '本地数据');
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(validate(data)));
  }

  function exportBackup(data) {
    const json = JSON.stringify(validate(data), null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `我的课表-${Schedule.shanghaiDate()}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importBackup(file) {
    const raw = await file.text();
    return parseBackup(raw, '所选文件');
  }

  function clear() {
    localStorage.removeItem(KEY);
  }

  globalThis.TimetableStore = { initial, load, save, validate, exportBackup, importBackup, clear };
})();
