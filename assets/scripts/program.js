'use strict';

(() => {
  const program = document.querySelector('#program');
  const bench = program.querySelector('.nest-bench');
  const host = program.querySelector('.nest-model');
  const stages = [...program.querySelectorAll('.stage')];
  const choices = [...program.querySelectorAll('[data-choice]')];
  const panels = [...program.querySelectorAll('[data-panel]')];
  const detail = program.querySelector('#step-detail');
  const toggle = program.querySelector('.nest-toggle');
  const terminal = program.querySelector('.nest-terminal');
  const leader = program.querySelector('.nest-leader');
  const wire = leader.querySelector('.nest-line');
  const frames = [...host.querySelectorAll('[data-look]')];
  const ports = [...host.querySelectorAll('[data-pin]')];
  const startPin = leader.querySelector('.nest-origin');
  const endPin = leader.querySelector('.nest-end');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const stacked = matchMedia('(max-width: 730px)');

  const readingTime = 7900;
  let selected = 0;
  let playing = !reduced.matches;
  let completed = false;
  let visible = false;
  let hovered = false;
  let timed = 0;
  let started = 0;
  let remaining = readingTime;

  function roundedRoute(points) {
    let path = 'M' + points[0].join(' ');
    for (let i = 1; i < points.length - 1; i++) {
      const before = points[i - 1],
        corner = points[i],
        after = points[i + 1];
      const a = Math.hypot(before[0] - corner[0], before[1] - corner[1]);
      const b = Math.hypot(after[0] - corner[0], after[1] - corner[1]);
      if (!a || !b) continue;
      const r = Math.min(7, a / 2, b / 2);
      const turn = (point, length) =>
        corner.map((value, j) => value + ((point[j] - value) * r) / length);
      path +=
        'L' + turn(before, a).join(' ') + 'Q' + corner.join(' ') + ' ' + turn(after, b).join(' ');
    }
    return path + 'L' + points[points.length - 1].join(' ');
  }

  function drawWire() {
    const rect = bench.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      leader.removeAttribute('data-ready');
      return;
    }
    const model = host.getBoundingClientRect();
    const port = ports[selected].getBoundingClientRect();
    const target = terminal.getBoundingClientRect();
    const x = port.left + port.width / 2 - rect.left;
    const y = port.top + port.height / 2 - rect.top;
    const tx = target.left - rect.left;
    const ty = target.top - rect.top;
    const front = selected % 2 === 0;
    const exitY = front
      ? Math.max(y + 5, model.bottom - rect.top - model.height * 0.034)
      : Math.min(y - 5, model.top - rect.top + model.height * 0.047);
    const points = [
      [x, y],
      [x, exitY],
    ];
    if (stacked.matches) {
      if (!front) {
        const edge = model.left - rect.left + 1;
        points.push([edge, exitY], [edge, ty - 12], [tx, ty - 12]);
      } else {
        points.push([tx, exitY]);
      }
    } else {
      const edge = Math.max(model.right - rect.left + 4, tx - 12);
      points.push([edge, exitY], [edge, ty]);
    }
    points.push([tx, ty]);
    const path = roundedRoute(points);
    wire.setAttribute('d', path);
    startPin.setAttribute('cx', x);
    startPin.setAttribute('cy', y);
    endPin.setAttribute('cx', tx);
    endPin.setAttribute('cy', ty);
    leader.setAttribute('data-ready', '');
  }

  function choose(index) {
    selected = index;
    stages.forEach((stage, i) => {
      stage.setAttribute('aria-pressed', String(i === selected));
      choices[i].setAttribute('aria-pressed', String(i === selected));
      panels[i].hidden = i !== selected;
      frames[i].classList.toggle('is-active', i === selected);
    });
    drawWire();
  }

  function stopTimer() {
    if (!timed) return;
    clearTimeout(timed);
    timed = 0;
    remaining = Math.max(100, remaining - (performance.now() - started));
  }

  function syncTimer() {
    toggle.setAttribute('aria-pressed', String(playing));
    toggle.setAttribute('aria-label', completed ? 'Baştan oynat' : 'Otomatik akış');
    toggle.querySelector('span').textContent = completed
      ? 'BAŞTAN OYNAT'
      : playing
        ? 'AKIŞI DURDUR'
        : 'AKIŞI BAŞLAT';
    detail.setAttribute('aria-live', playing ? 'off' : 'polite');
    if (!playing || !visible || hovered || document.hidden) {
      stopTimer();
      return;
    }
    if (timed) return;
    started = performance.now();
    timed = window.setTimeout(() => {
      timed = 0;
      remaining = readingTime;
      const next = Math.min(selected + 1, stages.length - 1);
      completed = next === stages.length - 1;
      if (completed) playing = false;
      choose(next);
      syncTimer();
    }, remaining);
  }

  function chooseManually(index) {
    completed = index === stages.length - 1;
    playing = false;
    syncTimer();
    remaining = readingTime;
    choose(index);
  }

  function connectControls(controls) {
    controls.forEach((stage, i) => {
      stage.addEventListener('click', () => chooseManually(i));
      stage.addEventListener('keydown', (event) => {
        const offset = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
        if (!(event.key in offset) && event.key !== 'Home' && event.key !== 'End') return;
        event.preventDefault();
        const next =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? stages.length - 1
              : (i + offset[event.key] + stages.length) % stages.length;
        chooseManually(next);
        controls[next].focus();
      });
    });
  }
  connectControls(stages);
  connectControls(choices);
  for (const control of [...stages, ...choices, detail]) {
    control.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') {
        hovered = true;
        syncTimer();
      }
    });
    control.addEventListener('pointerleave', () => {
      hovered = false;
      syncTimer();
    });
    control.addEventListener('focusin', () => {
      playing = false;
      syncTimer();
    });
  }
  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    if (completed) {
      completed = false;
      remaining = readingTime;
      choose(0);
    }
    playing = !playing;
    syncTimer();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) drawWire();
    syncTimer();
  });
  reduced.addEventListener('change', () => {
    if (reduced.matches) playing = false;
    syncTimer();
  });
  stacked.addEventListener('change', drawWire);
  if ('ResizeObserver' in window) {
    const resize = new ResizeObserver(drawWire);
    resize.observe(bench);
    resize.observe(host);
    resize.observe(detail);
  } else {
    window.addEventListener('resize', drawWire);
  }
  if (document.fonts) document.fonts.ready.then(drawWire);
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.2);
        if (visible) drawWire();
        syncTimer();
      },
      { threshold: [0, 0.2] }
    );
    observer.observe(bench);
  } else {
    const visibility = () => {
      const rect = bench.getBoundingClientRect();
      visible = rect.bottom > 0 && rect.top < window.innerHeight;
      syncTimer();
    };
    window.addEventListener('scroll', visibility, { passive: true });
    window.addEventListener('resize', visibility);
    visibility();
  }

  const linked = new Map(stages.flatMap((stage, i) => (stage.id ? [['#' + stage.id, i]] : [])));
  function openHash() {
    if (linked.has(location.hash)) chooseManually(linked.get(location.hash));
  }
  window.addEventListener('hashchange', openHash);
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    const link = event.target.closest && event.target.closest('a[href^="#"]');
    if (link && linked.has(link.getAttribute('href')))
      chooseManually(linked.get(link.getAttribute('href')));
  });
  choose(0);
  syncTimer();
  openHash();
})();
