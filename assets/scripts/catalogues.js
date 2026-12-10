'use strict';

(() => {
  const exhibits = document.querySelectorAll('.exhibit');
  const zoom = document.querySelector('.ex-photo-dialog');
  let zoomOpener = null;
  function openPhoto(opener, title) {
    if (!zoom || typeof zoom.showModal !== 'function') return false;
    const picture = opener.querySelector('img').cloneNode(false);
    picture.loading = 'eager';
    zoom.querySelector('[data-large-photo]').replaceChildren(picture);
    zoom.querySelector('[data-frame-name]').textContent = title;
    zoomOpener = opener;
    zoom.showModal();
    return true;
  }
  if (zoom && typeof zoom.showModal === 'function') {
    zoom.querySelector('button').addEventListener('click', () => zoom.close());
    zoom.addEventListener('close', () => {
      zoom.querySelector('[data-large-photo]').replaceChildren();
      zoomOpener?.focus({ preventScroll: true });
      zoomOpener = null;
    });
  }
  for (const exhibit of exhibits) {
    const list = exhibit.querySelector('[data-selectors]');
    const selectors = [...list.querySelectorAll('[data-pick]')];
    const entries = selectors.map((control) => document.getElementById(control.hash.slice(1)));
    if (!entries.length || entries.some((entry) => !entry)) continue;
    const people = exhibit.id === 'ekip';
    const select = exhibit.querySelector('.mobile-directory select');
    const count = exhibit.querySelector('[data-count]');
    const controls = exhibit.querySelector('.exhibit-turn');
    let active = -1;
    let touch = null;
    let lastSwipe = 0;

    function choose(next, updateAddress = false, focus = false) {
      if (next < 0 || next >= entries.length) return;
      const before = active;
      active = next;
      for (const [i, entry] of entries.entries()) {
        const selected = i === next;
        entry.hidden = !selected;
        entry.classList.toggle('just-shown', selected && before >= 0 && before !== next);
        const trigger = selectors[i];
        trigger.setAttribute('aria-selected', String(selected));
        trigger.tabIndex = selected ? 0 : -1;
      }
      if (count) count.textContent = next + 1 + ' / ' + entries.length;
      if (select) select.value = entries[next].id;
      if (focus) selectors[next].focus();
      if (updateAddress) {
        try {
          history.replaceState(history.state, '', '#' + entries[next].id);
        } catch {}
      }
    }
    function step(delta, focus = false) {
      choose((active + delta + entries.length) % entries.length, true, focus);
    }
    list.setAttribute('role', 'tablist');
    list.setAttribute('aria-orientation', people ? 'vertical' : 'horizontal');
    for (const [i, trigger] of selectors.entries()) {
      trigger.setAttribute('role', 'tab');
      trigger.setAttribute('aria-controls', entries[i].id);
      entries[i].setAttribute('role', 'tabpanel');
      entries[i].setAttribute('aria-labelledby', trigger.id);
      entries[i].tabIndex = 0;
      trigger.addEventListener('click', (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        e.preventDefault();
        choose(i, true);
      });
      trigger.addEventListener('keydown', (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const prev = people ? 'ArrowUp' : 'ArrowLeft';
        const next = people ? 'ArrowDown' : 'ArrowRight';
        if (![prev, next, 'Home', 'End', ' '].includes(e.key)) return;
        e.preventDefault();
        if (e.key === prev || e.key === next) step(e.key === prev ? -1 : 1, true);
        else choose(e.key === 'Home' ? 0 : e.key === 'End' ? entries.length - 1 : i, true, true);
      });
    }
    if (controls) {
      controls.hidden = false;
      controls.querySelector('[data-prev]').addEventListener('click', () => step(-1));
      controls.querySelector('[data-next]').addEventListener('click', () => step(1));
    }
    select?.addEventListener('change', () =>
      choose(
        entries.findIndex((entry) => entry.id === select.value),
        true
      )
    );
    exhibit.addEventListener('click', (e) => {
      const opener = e.target.closest('[data-enlarge]');
      if (!opener || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (Date.now() - lastSwipe < 450 || openPhoto(opener, selectors[active].textContent.trim()))
        e.preventDefault();
    });
    exhibit.addEventListener(
      'touchstart',
      (e) => {
        const t = e.touches[0];
        touch =
          e.touches.length === 1 && e.target.closest('.photo-mount,.person-portrait')
            ? [t.identifier, t.clientX, t.clientY]
            : null;
      },
      { passive: true }
    );
    exhibit.addEventListener(
      'touchcancel',
      () => {
        touch = null;
      },
      { passive: true }
    );
    exhibit.addEventListener(
      'touchend',
      (e) => {
        const initial = touch;
        touch = null;
        const t = e.changedTouches[0];
        if (!initial || !t || e.touches.length || t.identifier !== initial[0]) return;
        const dx = t.clientX - initial[1],
          dy = t.clientY - initial[2];
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.7) {
          lastSwipe = Date.now();
          step(dx < 0 ? 1 : -1);
        }
      },
      { passive: true }
    );
    const fromAddress = () => entries.findIndex((entry) => '#' + entry.id === location.hash);
    choose(Math.max(0, fromAddress()));
    exhibit.classList.add('is-mounted');
    window.addEventListener('hashchange', () => {
      const index = fromAddress();
      if (index >= 0) choose(index);
    });
  }
})();
(() => {
  if (!('IntersectionObserver' in window) || window.CSS?.supports('animation-timeline: view()'))
    return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (motion.matches) return;
  const panels = [...document.querySelectorAll('.photo-edition,.people-spread')];
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.remove('waiting');
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -4% 0px' }
  );
  for (const panel of panels) {
    if (panel.getBoundingClientRect().top < window.innerHeight) continue;
    panel.classList.add('catalog-lift', 'waiting');
    observer.observe(panel);
  }
  motion.addEventListener('change', () => {
    if (!motion.matches) return;
    observer.disconnect();
    panels.forEach((panel) => panel.classList.remove('waiting'));
  });
})();
