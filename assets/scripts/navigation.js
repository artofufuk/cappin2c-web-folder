'use strict';

(() => {
  const nav = document.querySelector('#navlinks');
  const mast = document.querySelector('.site-nav');
  if (!mast || !nav) return;
  let frosted;
  function syncSurface() {
    const next = window.scrollY > 6;
    if (frosted !== next) mast.classList.toggle('is-scrolled', next);
    frosted = next;
  }
  syncSurface();
  window.addEventListener('scroll', syncSurface, { passive: true });
  window.addEventListener('pageshow', syncSurface);

  const dialog = mast.querySelector('#site-drawer');
  if (typeof dialog?.showModal !== 'function') return;
  const menu = mast.querySelector('.menu-trigger');
  const close = dialog.querySelector('.menu-trigger-close');
  const home = mast.querySelector('.site-nav__slot');
  const sheet = dialog.querySelector('.menu-drawer__slot');
  const narrow = matchMedia('(max-width:479px)');
  let destination = null;
  mast.classList.add('has-drawer');

  menu.addEventListener('click', () => {
    if (dialog.open || !narrow.matches) return;
    destination = null;
    sheet.append(nav);
    dialog.showModal();
    menu.setAttribute('aria-expanded', 'true');
    close.focus({ preventScroll: true });
  });

  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (
      event.clientX < left ||
      event.clientX > right ||
      event.clientY < top ||
      event.clientY > bottom
    )
      dialog.close();
  });

  nav.addEventListener('click', (event) => {
    if (
      !dialog.open ||
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    destination = document.getElementById(link.hash.slice(1));
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    home.append(nav);
    menu.setAttribute('aria-expanded', 'false');
    if (destination) {
      const target = destination.querySelector('h1,h2') || destination;
      if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
      target.focus({ preventScroll: true });
    } else if (narrow.matches) {
      menu.focus({ preventScroll: true });
    } else {
      (nav.querySelector('[aria-current="location"]') || nav.querySelector('a'))?.focus({
        preventScroll: true,
      });
    }
    destination = null;
  });
  narrow.addEventListener('change', () => {
    if (dialog.open && !narrow.matches) dialog.close();
  });
})();
(() => {
  const index = document.querySelector('.chapter-index');
  const stops = [...index.querySelectorAll('a')];
  const sections = stops.map((link) => document.querySelector(link.hash));

  let queued = false;
  let selected = -1;
  function update() {
    queued = false;
    const cut = Math.min(innerHeight * 0.32, 260);
    let next = 0;
    sections.forEach((section, i) => {
      if (section.getBoundingClientRect().top <= cut) next = i;
    });
    if (next === selected) return;
    selected = next;
    index.classList.toggle('on-cover', !next);
    const id = stops[next].hash;
    for (const link of [...stops, ...document.querySelectorAll('#navlinks a')]) {
      if (link.hash === id) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }
  function requestUpdate() {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  }
  addEventListener('scroll', requestUpdate, { passive: true });
  addEventListener('resize', requestUpdate);
  addEventListener('load', requestUpdate);
  update();
})();
