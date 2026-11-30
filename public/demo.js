(() => {
  'use strict';
  const counts = [36, 29, 43, 0, 53, 41, 47, 52, 19, 0, 34, 28, 40, 52, 60,
    43, 15, 0, 50, 37, 44, 57, 0, 26, 40, 55, 34, 61, 48, 46];
  const chart = document.getElementById('chart');
  const detail = document.getElementById('chart-detail');
  const total = document.getElementById('trend-total');
  const rangeButtons = document.querySelectorAll('[data-range]');
  const fmt = new Intl.NumberFormat('zh-CN');
  const dayLabel = index => '11 月 ' + (index + 1) + ' 日';
  const describe = index => dayLabel(index) + ' · 完成 ' + counts[index] + ' 词';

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

  function draw(size) {
    const first = counts.length - size;
    const period = counts.slice(first);
    const sum = period.reduce((a, b) => a + b, 0);
    const step = Math.ceil(Math.max(...period) / 30) * 10;
    const max = step * 3;
    total.textContent = '近 ' + size + ' 天 · ' + fmt.format(sum) + ' 词次';
    const axis = node('div', 'axis');
    axis.setAttribute('aria-hidden', 'true');
    for (const value of [max, step * 2, step, 0]) axis.append(node('span', '', value));
    const plot = node('div', 'plot');
    plot.style.setProperty('--days', size);
    const dayButtons = [];
    let current;

    function select(button) {
      if (current) {
        current.tabIndex = -1;
        current.setAttribute('aria-pressed', 'false');
      }
      current = button;
      current.tabIndex = 0;
      current.setAttribute('aria-pressed', 'true');
      detail.textContent = button.title;
    }

    period.forEach((value, offset) => {
      const button = node('button');
      button.type = 'button';
      button.title = describe(first + offset);
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-pressed', 'false');
      button.tabIndex = -1;
      button.append(bar(100 * value / max));
      button.addEventListener('click', () => select(button));
      button.addEventListener('keydown', event => {
        const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        const neighbor = dayButtons[offset + direction];
        if (!neighbor) return;
        event.preventDefault();
        select(neighbor);
        neighbor.focus();
      });
      dayButtons.push(button);
      plot.append(button);
    });
    const labels = node('div', 'x-axis');
    for (const index of [first, first + Math.floor(size / 2), counts.length - 1]) {
      labels.append(node('span', '', '11/' + (index + 1)));
    }
    chart.replaceChildren(axis, plot, labels);
    select(dayButtons.at(-1));
  }

  rangeButtons.forEach(button => {
    button.addEventListener('click', () => {
      rangeButtons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      draw(Number(button.dataset.range));
    });
  });
  const week = counts.slice(-7);
  const widget = document.getElementById('widget-chart');
  for (const value of week) {
    const slot = node('span', 'mini-slot');
    slot.append(bar(100 * value / Math.max(...week)));
    widget.append(slot);
  }
  draw(7);
})();
