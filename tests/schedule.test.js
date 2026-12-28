'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseWeeks, formatWeeks, getWeekInfo, addDays, shanghaiDate } = require('../js/schedule.js');

const semester = { name: '秋季', startDate: '2026-09-07', totalWeeks: 16 };

test('连续、单双周、混合输入能简写并还原为有序周次', () => {
  for (const [text, expected] of [
    ['1-4', [1, 2, 3, 4]], ['1-7双', [2, 4, 6]], ['2-8单', [3, 5, 7]],
    ['1,3,5-8', [1, 3, 5, 6, 7, 8]], [' 9，1-3，3, 2 ', [1, 2, 3, 9]]
  ]) {
    assert.deepEqual(parseWeeks(text), expected);
    assert.deepEqual(parseWeeks(formatWeeks(expected)), expected);
  }
  assert.equal(formatWeeks(parseWeeks('1-16')), '1-16');
  assert.equal(formatWeeks(parseWeeks('1-16单')), '1-15单');
  assert.equal(formatWeeks(parseWeeks('1-16双')), '2-16双');
  assert.equal(formatWeeks([1, 3, 5, 6, 7, 8]), '1,3,5-8');
});

test('空值、零、倒序、无效片段和空单双周范围报错', () => {
  for (const text of ['', null, '0', '3-1', '2-2单', '1.2', '1,,3', '4-', '1 2', '双', '1-20单双']) {
    assert.throws(() => parseWeeks(text), /周/);
  }
  for (const values of [null, [], [0], [1.1], ['3']]) assert.throws(() => formatWeeks(values), /周/);
});

test('学期从周一开始，跨周与学期边界按自然日切换', () => {
  for (const [date, week, weekday, inSemester] of [
    ['2026-09-06', 0, 7, false], ['2026-09-07', 1, 1, true], ['2026-09-13', 1, 7, true],
    ['2026-09-14', 2, 1, true], ['2026-12-27', 16, 7, true], ['2026-12-28', 17, 1, false]
  ]) assert.deepEqual(getWeekInfo(date, semester), { week, weekday, inSemester });
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.throws(() => addDays('2027-02-29', 1), /日期/);
});

const { getClassesForDate, getTargetWarning } = require('../js/schedule.js');

function fixture() {
  return {
    version: 1, semester: { ...semester },
    periods: ['08', '09', '10', '11', '14', '15'].map((hr, i) => ({
      idx: i + 1, start: hr + ':00', end: hr + ':45'
    })),
    courses: [
      { id: 'math', name: '数学', location: 'A101', teacher: '王老师', color: '#235aff', note: '' },
      { id: 'physics', name: '物理', location: '二教', teacher: '李老师', color: '#235aff', note: '' }
    ],
    slots: [
      { id: 'late', courseId: 'physics', weekday: 1, startPeriod: 3, endPeriod: 4, weeks: parseWeeks('1-16') },
      { id: 'odd', courseId: 'math', weekday: 1, startPeriod: 1, endPeriod: 2, weeks: parseWeeks('1-16单'), location: 'A102' },
      { id: 'even', courseId: 'physics', weekday: 1, startPeriod: 5, endPeriod: 5, weeks: parseWeeks('1-16双') }
    ],
    calendarDays: [], overrides: []
  };
}

test('单双周独立匹配，按节次排序，优先显示本次安排地点', () => {
  const data = fixture();
  const odd = getClassesForDate('2026-09-07', data).classes;
  assert.deepEqual(odd.map(c => c.slotId), ['odd', 'late']);
  assert.deepEqual([odd[0].startTime, odd[0].endTime, odd[0].location, odd[1].location],
    ['08:00', '09:45', 'A102', '二教']);
  assert.deepEqual(getClassesForDate('2026-09-14', data).classes.map(c => c.slotId), ['late', 'even']);
  assert.deepEqual(getClassesForDate('2026-09-08', data).classes, []);
});

test('学期外没有临时加课或调入时，返回空列表和具体说明', () => {
  const data = fixture();
  for (const date of ['2026-08-31', '2026-12-28']) {
    const result = getClassesForDate(date, data);
    assert.equal(result.type, 'outside');
    assert.equal(result.classes.length, 0);
    assert.match(result.label, /学期/);
  }
});

test('学期开始前和结束后仍显示当天的加课与调入，保留学期外标记并按节次排序', () => {
  for (const target of ['2026-09-06', '2026-12-28']) {
    const data = fixture();
    data.overrides = [
      { id: 'a', type: 'add', date: target, name: '答疑', newStartPeriod: 5, newEndPeriod: 6 },
      { id: 'm', type: 'move', date: '2026-09-07', slotId: 'odd', newDate: target,
        newStartPeriod: 3, newEndPeriod: 4, newLocation: 'B102' },
      { id: 'other', type: 'add', date: '2026-12-30', courseId: 'physics', newStartPeriod: 1, newEndPeriod: 2 }
    ];
    const day = getClassesForDate(target, data);
    assert.equal(day.type, 'outside');
    assert.equal(day.inSemester, false);
    assert.deepEqual(day.classes.map(c => [c.changeType, c.name, c.startTime, c.endTime, c.inactive]), [
      ['move', '数学', '10:00', '11:45', false], ['add', '答疑', '14:00', '15:45', false]
    ]);
    const incoming = day.classes[0];
    assert.deepEqual([incoming.direction, incoming.otherDate, incoming.location], ['in', '2026-09-07', 'B102']);
    assert.equal(getClassesForDate('2026-09-07', data).classes[0].direction, 'out');
    assert.equal(getClassesForDate('2026-12-30', data).classes[0].name, '物理');
  }
});

test('学期外遇到节假日仍按假期处理，移除假期后显示已保存的加课和调入', () => {
  const data = fixture();
  const date = '2027-01-01';
  data.calendarDays.push({ date, type: 'holiday', name: '元旦' });
  data.overrides = [
    { id: 'a', type: 'add', date, name: '答疑', newStartPeriod: 1, newEndPeriod: 2 },
    { id: 'm', type: 'move', date: '2026-09-07', slotId: 'late', newDate: date, newStartPeriod: 3, newEndPeriod: 4 }
  ];
  assert.deepEqual(getClassesForDate(date, data).classes, []);
  data.calendarDays = [];
  assert.deepEqual(getClassesForDate(date, data).classes.map(c => c.overrideId), ['a', 'm']);
});

test('加课和调课仅按目标日提示节假日或学期外，普通上课日不提示', () => {
  const data = fixture();
  data.calendarDays.push({ date: '2027-01-01', type: 'holiday', name: '元旦' });
  for (const target of ['2026-09-07', '2026-09-06', '2026-12-28', '2027-01-01']) {
    for (const change of [{ type: 'add', date: target }, { type: 'move', date: '2026-09-14', newDate: target }]) {
      const warning = getTargetWarning(change, data);
      if (target === '2026-09-07') assert.equal(warning, '');
      else {
        assert.ok(warning.includes(target));
        assert.match(warning, target === '2027-01-01' ? /元旦/ : /学期外/);
      }
    }
  }
  for (const type of ['cancel', 'modify']) assert.equal(getTargetWarning({ type, date: '2027-01-01' }, data), '');
});

test('设备时区为 UTC 时仍按上海午夜切换今天和明天', () => {
  const previous = process.env.TZ;
  process.env.TZ = 'UTC';
  try {
    assert.equal(shanghaiDate(new Date('2026-12-31T15:59:59Z')), '2026-12-31');
    const today = shanghaiDate(new Date('2026-12-31T16:00:00Z'));
    assert.equal(today, '2027-01-01');
    assert.equal(addDays(today, 1), '2027-01-02');
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test('节假日优先于原课、调入和加课，保留假期名称', () => {
  const data = fixture();
  data.calendarDays.push({ date: '2026-09-07', type: 'holiday', name: '校庆假期' });
  data.overrides.push(
    { id: 'a', type: 'add', date: '2026-09-07', name: '答疑', newStartPeriod: 1, newEndPeriod: 2 },
    { id: 'b', type: 'move', date: '2026-09-14', slotId: 'even', newDate: '2026-09-07', newStartPeriod: 3, newEndPeriod: 4 }
  );
  const day = getClassesForDate('2026-09-07', data);
  assert.equal(day.label, '校庆假期');
  assert.equal(day.type, 'holiday');
  assert.deepEqual(day.classes, []);
});

test('学期外调休按指定单双周和星期取课，只应用补课当天的变动', () => {
  const data = fixture();
  data.calendarDays.push({ date: '2026-09-05', type: 'makeup', name: '调休补课', makeupWeek: 2, makeupWeekday: 1 });
  data.overrides.push(
    { id: 'a', type: 'cancel', date: '2026-09-14', slotId: 'even' },
    { id: 'b', type: 'modify', date: '2026-09-05', slotId: 'late', newLocation: '操场' }
  );
  const day = getClassesForDate('2026-09-05', data);
  assert.equal(day.type, 'makeup');
  assert.deepEqual(day.classes.map(c => [c.slotId, c.changeType, c.location]),
    [['late', 'modify', '操场'], ['even', '', '二教']]);
});

test('停课保留原记录，换节次、教室与教师只影响本次', () => {
  const data = fixture();
  data.overrides.push(
    { id: 'a', type: 'cancel', date: '2026-09-07', slotId: 'late', reason: '会议' },
    { id: 'b', type: 'modify', date: '2026-09-07', slotId: 'odd', newLocation: 'B101',
      newTeacher: '陈老师', newStartPeriod: 5, newEndPeriod: 6 }
  );
  const [off, changed] = getClassesForDate('2026-09-07', data).classes;
  assert.deepEqual([off.changeType, off.inactive, off.reason], ['cancel', true, '会议']);
  assert.deepEqual([changed.startTime, changed.endTime, changed.location, changed.teacher],
    ['14:00', '15:45', 'B101', '陈老师']);
  assert.deepEqual(changed.changes, ['改教室', '改教师', '改节次']);
  const original = getClassesForDate('2026-09-21', data).classes[0];
  assert.deepEqual([original.startTime, original.location, original.teacher], ['08:00', 'A102', '王老师']);
});

test('调课保留原日调走标志，在新日期显示新节次、地点和原教师', () => {
  const data = fixture();
  data.overrides.push({ id: 'm', type: 'move', slotId: 'odd', date: '2026-09-07', newDate: '2026-09-08',
    newStartPeriod: 3, newEndPeriod: 4, newLocation: '大礼堂', reason: '讲座' });
  const out = getClassesForDate('2026-09-07', data).classes[0];
  const into = getClassesForDate('2026-09-08', data).classes[0];
  assert.deepEqual([out.direction, out.inactive, out.location, out.otherDate], ['out', true, 'A102', '2026-09-08']);
  assert.deepEqual([into.direction, into.inactive, into.startTime, into.endTime, into.location, into.teacher, into.reason],
    ['in', false, '10:00', '11:45', '大礼堂', '王老师', '讲座']);
  data.overrides = [];
  assert.equal(getClassesForDate('2026-09-08', data).classes.length, 0);
  assert.equal(getClassesForDate('2026-09-07', data).classes[0].inactive, false);
});

test('同日停课、改课、调入、按名称及已有课程临时加课互不覆盖，计算不修改原数据', () => {
  const data = fixture();
  data.overrides = [
    { id: 'a', type: 'cancel', date: '2026-09-07', slotId: 'late' },
    { id: 'b', type: 'modify', date: '2026-09-07', slotId: 'odd', newTeacher: '赵老师' },
    { id: 'c', type: 'move', slotId: 'even', date: '2026-09-14', newDate: '2026-09-07', newStartPeriod: 5, newEndPeriod: 6 },
    { id: 'd', type: 'add', name: '实验', date: '2026-09-07', newStartPeriod: 1, newEndPeriod: 1, newLocation: '机房' },
    { id: 'e', type: 'add', courseId: 'physics', date: '2026-09-07', newStartPeriod: 4, newEndPeriod: 4 }
  ];
  const before = structuredClone(data);
  const items = getClassesForDate('2026-09-07', data).classes;
  assert.deepEqual(items.map(c => c.overrideId), ['d', 'b', 'a', 'e', 'c']);
  assert.deepEqual([items[0].name, items[0].location, items[3].name, items[3].teacher], ['实验', '机房', '物理', '李老师']);
  assert.deepEqual(data, before);
});

test('修改原排课的星期或周次时不再显示失效的调入，恢复原排课后重新生效', () => {
  const data = fixture();
  data.overrides = [{ id: 'm', type: 'move', slotId: 'odd', date: '2026-09-07',
    newDate: '2026-09-09', newStartPeriod: 2, newEndPeriod: 3 }];
  const slot = data.slots.find(s => s.id === 'odd');
  const incoming = () => getClassesForDate('2026-09-09', data).classes.length;
  assert.equal(incoming(), 1);
  slot.weekday = 2;
  assert.equal(incoming(), 0);
  slot.weekday = 1;
  slot.weeks = [3];
  assert.equal(incoming(), 0);
  slot.weeks = [1];
  assert.equal(incoming(), 1);
});
