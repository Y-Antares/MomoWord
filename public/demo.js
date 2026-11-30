(() => {
  'use strict';

  const counts = [
    36, 29, 43, 0, 53, 41, 47, 52, 19, 0, 34, 28, 40, 52, 60,
    43, 15, 0, 50, 37, 44, 57, 0, 26, 40, 55, 34, 61, 48, 46
  ];

  const chart = document.getElementById('chart');
  const detail = document.getElementById('chart-detail');
  const total = document.getElementById('trend-total');
  const rangeButtons = document.querySelectorAll('[data-range]');
  const calendarDetail = document.getElementById('calendar-detail');
  const fmt = new Intl.NumberFormat('zh-CN');

  const dayLabel = index => '11 月 ' + (index + 1) + ' 日';
  const describe = index => dayLabel(index) + ' · 完成 ' + counts[index] + ' 词';

  const calendarDays = [];
  let selectedDay = counts.length - 1;
  let range = 7;
  let trendDays = [];

  function node(tag, className, text) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text !== undefined) item.textContent = text;
    return item;
  }

  function bar(height) {
    const fill = node('span', 'bar');
    fill.style.setProperty('--height', height + '%');
    return fill;
  }

  function select(index) {
    selectedDay = index;

    const calendarFocus = calendarDays[index];
    for (const button of calendarDays) {
      button.tabIndex = button === calendarFocus ? 0 : -1;
      button.setAttribute('aria-pressed', String(button === calendarFocus));
    }
    calendarDetail.textContent = describe(index);

    const first = counts.length - range;
    const visible = trendDays[index - first];
    const trendFocus = visible ?? trendDays.at(-1);

    for (const button of trendDays) {
      button.tabIndex = button === trendFocus ? 0 : -1;
      button.setAttribute('aria-pressed', String(button === visible));
    }

    detail.textContent = visible
      ? describe(index)
      : dayLabel(index) + '的记录在当前趋势范围之外';
  }

  function addDateAction(button, index, steps, days, first) {
    button.type = 'button';
    button.title = describe(index);
    button.setAttribute('aria-label', button.title);
    button.addEventListener('click', () => select(index));

    button.addEventListener('keydown', event => {
      if (!Object.hasOwn(steps, event.key)) return;

      const next = index + steps[event.key];
      const neighbor = days[next - first];
      if (!neighbor) return;

      event.preventDefault();
      select(next);
      neighbor.focus();
    });
  }

  function drawCalendar() {
    const calendar = document.getElementById('calendar');
    const active = counts.filter(value => value > 0).length;

    document.getElementById('activity-summary').textContent =
      '2026 年 11 月 · 学习 ' + active + ' 天';

    for (const weekday of ['一', '二', '三', '四', '五', '六', '日']) {
      calendar.append(node('span', 'weekday', weekday));
    }

    const offset = (new Date(Date.UTC(2026, 10, 1)).getUTCDay() + 6) % 7;
    for (let i = 0; i < offset; i += 1) {
      calendar.append(node('span'));
    }

    const steps = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7
    };

    counts.forEach((value, index) => {
      const button = node('button', '', index + 1);
      button.dataset.level =
        value === 0 ? '0' :
        value < 25 ? '1' :
        value < 40 ? '2' :
        value < 60 ? '3' : '4';

      button.append(node('span', 'calendar-count', '· ' + value + ' 词'));
      addDateAction(button, index, steps, calendarDays, 0);
      calendarDays.push(button);
      calendar.append(button);
    });

    const best = document.getElementById('month-best');
    const highest = Math.max(...counts);
    best.title = describe(counts.indexOf(highest));
    best.replaceChildren(
      document.createTextNode(highest + ' '),
      node('small', '', '词')
    );
  }

  function draw(size) {
    range = size;

    const first = counts.length - size;
    const period = counts.slice(first);
    const sum = period.reduce((a, b) => a + b, 0);
    const step = Math.ceil(Math.max(...period) / 30) * 10;
    const max = step * 3;

    total.textContent = '近 ' + size + ' 天 · ' + fmt.format(sum) + ' 词次';

    const axis = node('div', 'axis');
    axis.setAttribute('aria-hidden', 'true');

    for (const value of [max, step * 2, step, 0]) {
      axis.append(node('span', '', value));
    }

    const plot = node('div', 'plot');
    plot.style.setProperty('--days', size);
    trendDays = [];

    const steps = { ArrowLeft: -1, ArrowRight: 1 };

    period.forEach((value, offset) => {
      const button = node('button');
      addDateAction(button, first + offset, steps, trendDays, first);
      button.append(bar(100 * value / max));
      trendDays.push(button);
      plot.append(button);
    });

    const labels = node('div', 'x-axis');
    for (const index of [first, first + Math.floor(size / 2), counts.length - 1]) {
      labels.append(node('span', '', '11/' + (index + 1)));
    }

    chart.replaceChildren(axis, plot, labels);
    select(selectedDay);
  }

  rangeButtons.forEach(button => {
    button.addEventListener('click', () => {
      rangeButtons.forEach(item => {
        item.setAttribute('aria-pressed', String(item === button));
      });
      draw(Number(button.dataset.range));
    });
  });

  const week = counts.slice(-7);
  const weekMax = Math.max(...week);
  const widget = document.getElementById('widget-chart');

  for (const value of week) {
    const slot = node('span', 'mini-slot');
    slot.append(bar(100 * value / weekMax));
    widget.append(slot);
  }

  drawCalendar();
  draw(7);
})();