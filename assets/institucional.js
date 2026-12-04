(() => {
  'use strict';
  const root = document.documentElement;
  const institutionHeader = document.querySelector('.gfp-institution-header');
  const appHeader = document.querySelector('.gfp-header');
  const menuToggle = document.querySelector('.gfp-institution-menu-toggle');
  let frame = 0;
  function sizeLayout() {
    const values = {
      '--gfp-visible-height': `${Math.round(window.visualViewport?.height || window.innerHeight)}px`,
      '--gfp-sticky-header-height': `${Math.ceil(appHeader?.getBoundingClientRect().height || 0)}px`,
      '--gfp-institution-header-height': `${Math.ceil(institutionHeader?.getBoundingClientRect().height || 0)}px`
    };
    for (const [name, value] of Object.entries(values)) {
      if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
    }
  }
  function schedule() {cancelAnimationFrame(frame); frame = requestAnimationFrame(sizeLayout);}
  for (const link of document.querySelectorAll('[data-institution-contact]')) {
    const target = new URL(window.location.href);
    target.hash = 'contacto-institucional';
    link.href = target.href;
  }
  function setMenu(open) {
    institutionHeader.classList.toggle('menu-open', open);
    menuToggle.setAttribute('aria-expanded', String(open));
  }
  menuToggle?.addEventListener('click', () => setMenu(menuToggle.getAttribute('aria-expanded') !== 'true'));
  institutionHeader?.addEventListener('keydown', event => {
    if (event.key === 'Escape' && institutionHeader.classList.contains('menu-open')) {
      event.preventDefault();event.stopPropagation();setMenu(false);menuToggle.focus();
    }
  });
  document.querySelector('.gfp-institution-nav')?.addEventListener('click', event => {
    if (event.target.closest('a')) setMenu(false);
  });
  sizeLayout();
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(schedule);
    for (const element of [institutionHeader, appHeader]) if (element) observer.observe(element);
  }
  window.addEventListener('resize', schedule, {passive: true});
  window.visualViewport?.addEventListener('resize', schedule, {passive: true});
  if (document.fonts?.ready) document.fonts.ready.then(schedule);
})();
