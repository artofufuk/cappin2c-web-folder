'use strict';

(() => {
  const viewport = document.querySelector('.viewport');
  const slides = [...document.querySelectorAll('.slide')];
  const dots = [...document.querySelectorAll('[data-slide]')];
  const slider = document.querySelector('.slider');
  const playback = slider.querySelector('.playback');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const captions = slides.map((slide) =>
    slide.querySelector('.story-title').innerText.replace(/\s+/g, ' ')
  );
  let heroScene;
  let clearHeadline = () => {};
  const cameraShots = [...slider.querySelectorAll('.camera-shot')];
  let activeSlide = 0;
  let engine = null;
  let playing = !reducedMotion.matches;
  let onScreen = true;
  let hovering = false;
  let frame;
  let timer;
  let deadline = 0;
  const slideDuration = 9000;
  let remaining = slideDuration;

  function setSliderState(index) {
    if (index !== activeSlide) {
      clearTimeout(timer);
      deadline = 0;
      remaining = slideDuration;
      cameraShots.forEach((shot, i) => {
        shot.classList.toggle('is-leaving', i === activeSlide);
        shot.classList.toggle('is-current', i === index);
      });
      slider.classList.add('camera-running');
      heroScene?.select(index);
      revealHeadline(slides[index]);
    }
    activeSlide = index;
    document.querySelector('.journey-count b').textContent = String(index + 1).padStart(2, '0');
    dots.forEach((dot, i) => dot.setAttribute('aria-current', String(index === i)));
    slides.forEach((slide, i) => {
      slide.inert = i !== index;
    });
    document.querySelector('#slide-status').textContent =
      index + 1 + ' / ' + slides.length + '. ' + captions[index];
    schedule();
  }

  function goTo(index) {
    const target = (index + slides.length) % slides.length;
    if (engine) {
      engine.scrollTo(target, reducedMotion.matches);
    } else {
      viewport.scrollTo({
        left: viewport.clientWidth * target,
        behavior: reducedMotion.matches ? 'instant' : 'smooth',
      });
    }
  }

  function schedule() {
    clearTimeout(timer);
    if (deadline) remaining = Math.max(0, deadline - performance.now());
    deadline = 0;
    if (!playing || !onScreen || document.hidden || hovering) return;
    deadline = performance.now() + remaining;
    timer = setTimeout(() => {
      deadline = 0;
      goTo(activeSlide + 1);
    }, remaining);
  }

  function setPlayback(enabled) {
    playing = enabled;
    playback.setAttribute('aria-pressed', String(enabled));
    playback.setAttribute(
      'aria-label',
      enabled ? 'Otomatik oynatmayı durdur' : 'Slaytları otomatik oynat'
    );
    document.querySelector('#slide-status').setAttribute('aria-live', enabled ? 'off' : 'polite');
    schedule();
  }

  function manual(index) {
    setPlayback(false);
    goTo(index);
  }
  slider.querySelector('.prev').addEventListener('click', () => manual(activeSlide - 1));
  slider.querySelector('.next').addEventListener('click', () => manual(activeSlide + 1));
  dots.forEach((dot, i) => dot.addEventListener('click', () => manual(i)));
  playback.addEventListener('click', () => setPlayback(!playing));
  viewport.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const targets = {
      ArrowLeft: activeSlide - 1,
      ArrowRight: activeSlide + 1,
      Home: 0,
      End: slides.length - 1,
    };
    manual(targets[event.key]);
  });
  viewport.addEventListener(
    'scroll',
    () => {
      if (engine || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setSliderState(
          Math.min(
            slides.length - 1,
            Math.max(0, Math.round(viewport.scrollLeft / viewport.clientWidth))
          )
        );
      });
    },
    { passive: true }
  );
  viewport.addEventListener('pointerdown', () => setPlayback(false), { passive: true });
  slider.addEventListener('focusin', (event) => {
    if (event.target !== playback) setPlayback(false);
  });
  slider.addEventListener('pointerenter', (event) => {
    hovering = event.pointerType === 'mouse';
    schedule();
  });
  slider.addEventListener('pointerleave', () => {
    hovering = false;
    schedule();
  });
  document.addEventListener('visibilitychange', schedule);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      onScreen = entries[0].isIntersecting;
      slider.classList.toggle('hero-inview', onScreen);
      schedule();
    }).observe(slider);
  }
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) setPlayback(false);
  });

  function enhanceSlider() {
    if (!window.EmblaCarousel || engine) return;
    const startIndex = activeSlide;
    viewport.classList.add('embla-on');
    viewport.scrollLeft = 0;
    try {
      engine = window.EmblaCarousel(viewport, {
        loop: true,
        startIndex,
        align: 'start',
        duration: 27,
      });
    } catch {
      viewport.classList.remove('embla-on');
      return;
    }
    engine.on('select', () => setSliderState(engine.selectedScrollSnap()));
    setSliderState(engine.selectedScrollSnap());
  }
  heroScene = initCappBoard(slider.querySelector('.journey-stage'), {
    mode: 'hero',
    reducedMotion,
    onSelect: manual,
  });
  enhanceSlider();
  setSliderState(0);
  setPlayback(playing);
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => {
      if (activeSlide === 0 && onScreen && !document.hidden) revealHeadline(slides[0]);
    });
  }

  function revealHeadline(slide) {
    clearHeadline();
    const title = slide.querySelector('.story-title');
    if (!title || reducedMotion.matches) return;

    const layer = title.querySelector('.readout').cloneNode(true);
    layer.className = 'type-grain';
    layer.setAttribute('aria-hidden', 'true');
    title.append(layer);
    title.classList.add('etching');

    const timeout = setTimeout(finish, 720);
    function finish() {
      clearTimeout(timeout);
      layer.removeEventListener('animationend', finish);
      layer.remove();
      title.classList.remove('etching');
      clearHeadline = () => {};
    }
    clearHeadline = finish;
    layer.addEventListener('animationend', finish, { once: true });
  }
})();
