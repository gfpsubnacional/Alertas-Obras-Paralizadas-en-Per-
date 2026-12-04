(() => {
  'use strict';
  const section = document.documentElement.dataset.section;
  if (!['alertas', 'paralizadas'].includes(section)) return;
  const target = new URL('../aplicativo.html', window.location.href);
  target.search = window.location.search;
  target.searchParams.set('seccion', section);
  target.searchParams.set('v', '20261204-rutas1');
  target.hash = window.location.hash;
  window.location.replace(target.href);
})();
