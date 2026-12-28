(function () {
  'use strict';

  const DAY = 86400000;
  const china = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
  });

  class InputError extends Error {}
  function check(valid, message) {
    if (!valid) throw new InputError(message);
  }

  function shanghaiDate(now = Date.now()) {
    const parts = Object.fromEntries(china.formatToParts(now).map(p => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  }

  // 日历日以 UTC 零点作序数，设备时区和夏令时不会影响加减天数。
  function dayNumber(date) {
    check(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date), '日期格式应为 YYYY-MM-DD。');
    const ms = Date.parse(date + 'T00:00:00Z');
    check(Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date, '日期不存在。');
    return ms / DAY;
  }

  function addDays(date, days) {
    const next = new Date((dayNumber(date) + days) * DAY);
    check(next.getUTCFullYear() >= 1 && next.getUTCFullYear() <= 9999, '日期超出可用范围。');
    return next.toISOString().slice(0, 10);
  }

  function weekday(date) {
    return new Date(dayNumber(date) * DAY).getUTCDay() || 7;
  }

  function getWeekInfo(date, semester) {
    const week = Math.floor((dayNumber(date) - dayNumber(semester.startDate)) / 7) + 1;
    return { week, weekday: weekday(date), inSemester: week >= 1 && week <= semester.totalWeeks };
  }

  function parseWeeks(text) {
    check(typeof text === 'string' && text.trim(), '请填写上课周次。');
    const weeks = new Set();
    for (const token of text.split(/[,，、]/)) {
      const match = token.trim().match(/^(\d{1,4})(?:\s*[-–—~至]\s*(\d{1,4}))?\s*([单双])?$/);
      check(match, `“${token}”不是有效周次，请按 1-16、1-16单 或 1,3,5-8 填写。`);
      const start = Number(match[1]);
      const end = Number(match[2] || match[1]);
      check(start > 0 && end >= start, '周次从 1 开始，结束周不能早于开始周。');
      const parity = match[3];
      const first = parity && start % 2 !== Number(parity === '单') ? start + 1 : start;
      check(first <= end, `“${token}”内没有符合单双周条件的周次。`);
      for (let i = first; i <= end; i += parity ? 2 : 1) weeks.add(i);
    }
    return [...weeks].sort((a, b) => a - b);
  }

  function formatWeeks(values) {
    check(Array.isArray(values) && values.length && values.every(w => Number.isInteger(w) && w > 0 && w <= 9999),
      '周次必须为正整数。');
    const weeks = [...new Set(values)].sort((a, b) => a - b);
    const parts = [];
    for (let i = 0; i < weeks.length;) {
      const start = weeks[i];
      const step = weeks[i + 1] - start;
      let j = i;
      if (step === 1 || step === 2) {
        while (weeks[j + 1] - weeks[j] === step) j++;
        if (step === 2 && weeks[j + 1] === weeks[j] + 1) j--;
        if (step === 2 && j - i < 2) j = i;
      }
      const suffix = step === 2 ? (start % 2 ? '单' : '双') : '';
      parts.push(j === i ? String(start) : `${start}-${weeks[j]}${suffix}`);
      i = j + 1;
    }
    return parts.join(',');
  }

  function dayInfo(date, data) {
    const info = getWeekInfo(date, data.semester);
    const special = (data.calendarDays || []).find(d => d.date === date);
    const day = { date, ...info, type: 'regular', label: '', classes: [] };
    if (special?.type === 'holiday') {
      day.type = 'holiday';
      day.label = special.name;
    } else if (special?.type === 'makeup') {
      day.type = 'makeup';
      day.label = special.name;
      day.makeupWeek = special.makeupWeek;
      day.makeupWeekday = special.makeupWeekday;
    } else if (!info.inSemester) {
      day.type = 'outside';
      day.label = info.week < 1 ? '学期尚未开始' : '学期已结束';
    }
    return day;
  }

  function getTargetWarning(change, data) {
    if (change.type !== 'add' && change.type !== 'move') return '';
    const moving = change.type === 'move';
    const target = moving ? change.newDate : change.date;
    const day = dayInfo(target, data);
    if (day.type === 'holiday') {
      const effect = moving ? '原课程会标记为已调走，假期当天不会显示调入的课程。' : '假期当天不会显示这次临时加课。';
      return `${target} 是节假日“${day.label}”。${effect}`;
    }
    if (day.type === 'outside') {
      return `${target} 在学期外，保存后当天课表仍会显示${moving ? '调入的课程' : '临时加课'}。`;
    }
    return '';
  }

  function matches(slot, day) {
    return (day.inSemester || day.type === 'makeup') &&
      slot.weekday === (day.makeupWeekday ?? day.weekday) && slot.weeks.includes(day.makeupWeek ?? day.week);
  }

  function baseLesson(course, slot) {
    return { slotId: slot?.id, courseId: course?.id, name: course?.name, teacher: course?.teacher || '',
      location: slot?.location || course?.location || '', color: course?.color || '#285bea', note: course?.note || '',
      startPeriod: slot?.startPeriod, endPeriod: slot?.endPeriod, changeType: '', reason: '', inactive: false };
  }

  function applyChange(item, change, incoming = false) {
    if (!change) return item;
    const { id, type, date, newDate, newStartPeriod, newEndPeriod, newLocation, newTeacher } = change;
    const inactive = type === 'cancel' || (type === 'move' && !incoming);
    const result = { ...item, overrideId: id, changeType: type, reason: change.reason || '', inactive };
    if (type === 'move') {
      result.direction = incoming ? 'in' : 'out';
      result.otherDate = incoming ? date : newDate;
    }
    if (!inactive) {
      result.name = item.name || change.name;
      result.startPeriod = newStartPeriod ?? item.startPeriod;
      result.endPeriod = newEndPeriod ?? item.endPeriod;
      result.location = newLocation ?? item.location;
      result.teacher = newTeacher ?? item.teacher;
    }
    if (type === 'modify') {
      result.changes = [];
      if (result.location !== item.location) result.changes.push('改教室');
      if (result.teacher !== item.teacher) result.changes.push('改教师');
      if (result.startPeriod !== item.startPeriod || result.endPeriod !== item.endPeriod) result.changes.push('改节次');
    }
    return result;
  }

  function getClassesForDate(date, data) {
    const result = dayInfo(date, data);
    if (result.type === 'holiday') return result;
    const courses = new Map(data.courses.map(c => [c.id, c]));
    const overrides = data.overrides || [];
    const changes = new Map(overrides.filter(o => o.date === date && o.slotId).map(o => [o.slotId, o]));
    const lessons = [];
    for (const slot of data.slots) {
      if (!matches(slot, result)) continue;
      const base = baseLesson(courses.get(slot.courseId), slot);
      lessons.push(applyChange(base, changes.get(slot.id)));
    }
    for (const o of overrides) {
      if (o.type === 'move' && o.newDate === date) {
        const slot = data.slots.find(s => s.id === o.slotId);
        // 原排课改了星期或周次后，已不存在的课不能再调入。
        if (slot && matches(slot, dayInfo(o.date, data))) {
          lessons.push(applyChange(baseLesson(courses.get(slot.courseId), slot), o, true));
        }
      }
      if (o.type === 'add' && o.date === date) {
        lessons.push(applyChange(baseLesson(courses.get(o.courseId)), o));
      }
    }
    result.classes = lessons.map(item => ({
      ...item, startTime: data.periods[item.startPeriod - 1].start, endTime: data.periods[item.endPeriod - 1].end
    })).sort((a, b) => a.startPeriod - b.startPeriod || a.endPeriod - b.endPeriod);
    return result;
  }

  const api = { InputError, check, shanghaiDate, dayNumber, addDays, weekday,
    getWeekInfo, parseWeeks, formatWeeks, dayInfo, getTargetWarning, matches, baseLesson, getClassesForDate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.Schedule = api;
})();
