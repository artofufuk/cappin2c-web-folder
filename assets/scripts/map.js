'use strict';

(() => {
  const atlas = document.querySelector('.campus-map');
  const map = atlas.querySelector('.map');
  const image = map.querySelector('.map-art');
  const zoomIn = atlas.querySelector('[data-zoom="in"]');
  const zoomOut = atlas.querySelector('[data-zoom="out"]');
  const reset = atlas.querySelector('[data-zoom="reset"]');
  const readout = atlas.querySelector('.campus-map-ratio');
  const status = atlas.querySelector('#zoom-status');
  let scale = 1;
  let x = 0;
  let y = 0;
  let drag = null;

  function draw() {
    const limitX = (map.clientWidth * (scale - 1)) / 2;
    const limitY = (map.clientHeight * (scale - 1)) / 2;
    x = Math.max(-limitX, Math.min(limitX, x));
    y = Math.max(-limitY, Math.min(limitY, y));
    image.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
    map.classList.toggle('zoomed', scale > 1);
    zoomOut.disabled = scale === 1;
    zoomIn.disabled = scale === 3;
    readout.textContent = '%' + Math.round(scale * 100);
  }

  function setScale(next) {
    const previous = scale;
    scale = Math.max(1, Math.min(3, next));
    x *= scale / previous;
    y *= scale / previous;
    draw();
    status.textContent = 'Harita büyütme oranı yüzde ' + Math.round(scale * 100);
  }

  function resetView() {
    x = 0;
    y = 0;
    setScale(1);
  }

  zoomIn.addEventListener('click', () => setScale(scale + 0.5));
  zoomOut.addEventListener('click', () => setScale(scale - 0.5));
  reset.addEventListener('click', resetView);
  map.addEventListener('pointerdown', (event) => {
    if (scale === 1 || drag || event.button !== 0) return;
    drag = { id: event.pointerId, startX: event.clientX - x, startY: event.clientY - y };
    map.setPointerCapture(event.pointerId);
  });
  map.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    x = event.clientX - drag.startX;
    y = event.clientY - drag.startY;
    draw();
  });
  map.addEventListener('lostpointercapture', () => {
    drag = null;
  });
  map.addEventListener('keydown', (event) => {
    if (event.target !== map || event.ctrlKey || event.metaKey || event.altKey) return;
    switch (event.key) {
      case '+':
      case '=':
        setScale(scale + 0.5);
        break;
      case '-':
        setScale(scale - 0.5);
        break;
      case 'Home':
        resetView();
        break;
      case 'ArrowRight':
        x -= 32;
        break;
      case 'ArrowLeft':
        x += 32;
        break;
      case 'ArrowUp':
        y += 32;
        break;
      case 'ArrowDown':
        y -= 32;
        break;
      default:
        return;
    }
    event.preventDefault();
    draw();
  });
  window.addEventListener('resize', draw);
  draw();
})();
