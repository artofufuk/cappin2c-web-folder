'use strict';

(() => {
  const section = document.querySelector('.admissions');
  const frames = [...section.querySelectorAll('.admissions-image')];
  const toggle = section.querySelector('.admissions-play');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let active = 0;
  let running = !motion.matches;
  let visible = !('IntersectionObserver' in window);
  let timer;

  function schedule() {
    clearTimeout(timer);
    toggle.setAttribute('aria-pressed', String(running));
    toggle.setAttribute(
      'aria-label',
      running ? 'Fotoğraf geçişini durdur' : 'Fotoğraf geçişini başlat'
    );
    if (running && visible && !document.hidden) timer = setTimeout(advance, 2000);
  }
  function advance() {
    for (let step = 1; step < frames.length; step++) {
      const next = (active + step) % frames.length;
      if (!frames[next].complete || !frames[next].naturalWidth) continue;
      frames[active].classList.remove('is-current');
      frames[next].classList.add('is-current');
      active = next;
      break;
    }
    schedule();
  }
  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    running = !running;
    schedule();
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      schedule();
    }).observe(section);
  }
  motion.addEventListener('change', () => {
    running = !motion.matches;
    schedule();
  });
  document.addEventListener('visibilitychange', schedule);
  schedule();
})();
