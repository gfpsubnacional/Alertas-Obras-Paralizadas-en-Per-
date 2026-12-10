/*
 * Visor de seguimiento satelital (v2).
 *
 * Se carga después del script principal de aplicativo.html y de panel-obra.js.
 * Reordena el visor existente (fuentes arriba del mapa, línea de tiempo y nota
 * debajo, resumen de la obra a la derecha) y añade la fuente "PeruSat-1" con
 * las imágenes del Sistema Satelital Peruano registradas en
 * assets/perusat-images.js (window.PERUSAT_IMAGES, por código INFOBRAS).
 * Para volver al visor anterior basta con quitar las dos líneas que cargan
 * visor-satelital.css y visor-satelital.js.
 */
(() => {
  'use strict';

  const requeridas = {
    openSatelliteModal: typeof openSatelliteModal, switchSatelliteProvider: typeof switchSatelliteProvider,
    setSatelliteLayer: typeof setSatelliteLayer, activateSatellitePeriod: typeof activateSatellitePeriod,
    renderSatelliteTimeline: typeof renderSatelliteTimeline, satelliteModal: typeof satelliteModal,
    satelliteProvider: typeof satelliteProvider, satellitePeriods: typeof satellitePeriods,
    satelliteSourceButtons: typeof satelliteSourceButtons, satelliteProviderNote: typeof satelliteProviderNote,
    satelliteSource: typeof satelliteSource, formatReleaseDate: typeof formatReleaseDate
  };
  const faltan = Object.entries(requeridas).filter(([, tipo]) => tipo === 'undefined').map(([nombre]) => nombre);
  if (faltan.length || !satelliteModal) {
    console.warn('[visor-satelital] Se mantiene el visor original. Falta:', faltan.join(', '));
    return;
  }

  const PERUSAT = {
    nombre: 'PeruSat-1',
    fuente: 'Sistema Satelital Peruano (PeruSat-1) · CONIDA'
  };

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const nodo = (tag, className, html) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (html !== undefined) el.innerHTML = html;
    return el;
  };
  const codigoDe = (work) => String(work?.facts?.['Código Infobras'] || '').trim();
  const imagenesPeruSat = (work) => {
    const registro = window.PERUSAT_IMAGES || {};
    return (registro[codigoDe(work)] || [])
      .filter((img) => img && img.src)
      .slice()
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  };
  const fechaTexto = (img) => img.date ? formatReleaseDate(img.date) : (img.label || 'Sin fecha');

  // ---------- reorganizar el visor ----------
  const modal = satelliteModal;
  modal.classList.add('sat2');
  const q = (sel) => modal.querySelector(sel);
  const heading = q('.satellite-heading');
  const main = q('.satellite-main');
  const wrap = q('.satellite-image-wrap');
  const side = q('.satellite-side');
  const tabs = q('.satellite-source-tabs');
  const reset = q('.satellite-reset');
  const timebar = q('.satellite-timebar');
  const note = q('.satellite-provider-note');
  const method = q('.satellite-method-source');

  const chips = nodo('ul', 'sat2-chips');
  chips.setAttribute('aria-label', 'Identificación de la obra');
  heading?.append(chips);

  const toolbar = nodo('div', 'sat2-toolbar');
  main.prepend(toolbar);
  if (tabs) toolbar.append(tabs);
  if (reset) toolbar.append(reset);
  const pie = nodo('div', 'sat2-below');
  wrap.after(pie);
  if (timebar) pie.append(timebar);
  if (note) pie.append(note);

  // Nombres cortos para que todas las fuentes quepan en una fila.
  const nombresCortos = {google: 'Google satelital', 'google-pro': 'Google Earth', esri: 'Esri histórico'};
  satelliteSourceButtons.forEach((boton) => {
    const texto = boton.querySelector('span');
    if (texto && nombresCortos[boton.dataset.source]) {
      boton.title = boton.title || texto.textContent;
      texto.textContent = nombresCortos[boton.dataset.source];
    }
  });

  // Fuente PeruSat-1 (solo visible si la obra tiene imágenes registradas).
  const botonPeru = nodo('button', 'satellite-source-btn sat2-perusat-btn',
    `<i data-lucide="satellite" aria-hidden="true"></i><span>${PERUSAT.nombre}</span>`);
  botonPeru.type = 'button';
  botonPeru.dataset.source = 'perusat';
  botonPeru.title = 'Imágenes del Sistema Satelital Peruano';
  botonPeru.hidden = true;
  tabs?.append(botonPeru);
  botonPeru.addEventListener('click', () => switchSatelliteProvider('perusat'));

  const peruVista = nodo('figure', 'sat2-perusat-view');
  peruVista.hidden = true;
  const peruImg = nodo('img');
  peruImg.decoding = 'async';
  const peruCaption = nodo('figcaption');
  peruVista.append(peruImg, peruCaption);
  wrap.append(peruVista);

  // Columna derecha: resumen, galería PeruSat, datos y nota plegable.
  const estado = nodo('section', 'sat2-status');
  const galeria = nodo('section', 'sat2-gallery');
  galeria.hidden = true;
  side.prepend(estado, galeria);
  if (method) {
    const detalles = nodo('details', 'sat2-method');
    detalles.append(nodo('summary', '', 'Nota metodológica y fuentes'));
    method.replaceWith(detalles);
    detalles.append(method);
  }

  // ---------- PeruSat: líneas de tiempo e imagen ----------
  let peruOverlay = null;

  function periodosPeruSat(work) {
    return imagenesPeruSat(work).map((img) => ({
      label: img.date ? img.date.slice(0, 4) : (img.label || 'Imagen'),
      year: img.date ? Number(img.date.slice(0, 4)) : 0,
      releaseDate: img.date || '',
      dateLabel: fechaTexto(img),
      capture: img,
      source: 'perusat'
    }));
  }

  function ocultarPeruSat() {
    peruVista.hidden = true;
    peruImg.removeAttribute('src');
    wrap.classList.remove('sat2-showing-perusat');
    if (peruOverlay && typeof satelliteMap !== 'undefined' && satelliteMap) satelliteMap.removeLayer(peruOverlay);
    peruOverlay = null;
    galeria.querySelectorAll('.sat2-thumb').forEach((b) => b.classList.remove('active'));
  }

  function mostrarPeruSat(work, period, resetView) {
    const img = period?.capture;
    if (!img) return;
    if (typeof satelliteLayer !== 'undefined' && satelliteLayer && satelliteMap) {
      satelliteMap.removeLayer(satelliteLayer);
      satelliteLayer = null;
    }
    ocultarPeruSat();
    if (typeof satelliteGoogleProImage !== 'undefined') {
      satelliteGoogleProImage.style.display = 'none';
      satelliteGoogleProImage.classList.remove('active');
    }
    if (typeof satelliteGoogleProPanel !== 'undefined') satelliteGoogleProPanel.classList.remove('active');
    if (timebar) timebar.style.display = 'grid';
    const fecha = fechaTexto(img);

    if (Array.isArray(img.bounds) && img.bounds.length === 2 && satelliteMap) {
      // Imagen georreferenciada: se superpone sobre el mapa.
      peruOverlay = L.imageOverlay(img.src, img.bounds, {opacity: 1, alt: `Imagen ${PERUSAT.nombre} del ${fecha}`}).addTo(satelliteMap);
      if (resetView) satelliteMap.fitBounds(img.bounds, {padding: [12, 12], maxZoom: 19});
      satelliteMap.invalidateSize();
    } else {
      // Imagen sin georreferencia: se muestra completa sobre el área del mapa.
      peruImg.src = img.src;
      peruImg.alt = `Imagen ${PERUSAT.nombre} de la obra, ${fecha}`;
      peruCaption.innerHTML = `${esc(PERUSAT.nombre)} · ${esc(fecha)} · <a href="${esc(img.src)}" target="_blank" rel="noopener">Abrir imagen completa</a>`;
      peruVista.hidden = false;
      wrap.classList.add('sat2-showing-perusat');
    }

    satelliteProviderNote.textContent = `Imagen ${PERUSAT.nombre} del ${fecha}.${img.note ? ` ${img.note}` : ''}`;
    satelliteProviderNote.classList.add('active');
    satelliteProviderNote.classList.toggle('with-timeline', true);
    satelliteSource.textContent = `Fuente: ${PERUSAT.fuente}. Imagen del ${fecha}, registrada para el código INFOBRAS ${codigoDe(work)}.`;
    const indice = satellitePeriods.indexOf(period);
    galeria.querySelectorAll('.sat2-thumb').forEach((b) => b.classList.toggle('active', Number(b.dataset.index) === indice));
  }

  // ---------- reemplazos de funciones del visor ----------
  const originalSwitch = switchSatelliteProvider;
  const originalLayer = setSatelliteLayer;
  const originalOpen = openSatelliteModal;

  window.switchSatelliteProvider = function switchSatelliteProviderV2(provider) {
    botonPeru.classList.toggle('active', provider === 'perusat');
    if (provider !== 'perusat') {
      ocultarPeruSat();
      return originalSwitch(provider);
    }
    satelliteProvider = 'perusat';
    satelliteSourceButtons.forEach((b) => b.classList.remove('active'));
    satelliteItems = [];
    satellitePeriods = periodosPeruSat(satelliteWork);
    if (!satellitePeriods.length) return originalSwitch('google');
    renderSatelliteTimeline(satellitePeriods, `Ver imagen ${PERUSAT.nombre} del`);
    activateSatellitePeriod(satellitePeriods.length - 1, true);
  };

  window.setSatelliteLayer = function setSatelliteLayerV2(item, work, period, resetView = false) {
    if (satelliteProvider === 'perusat') return mostrarPeruSat(work, period, resetView);
    ocultarPeruSat();
    return originalLayer(item, work, period, resetView);
  };

  function pintarGaleria(work, periodos) {
    if (!periodos.length) {
      galeria.hidden = true;
      galeria.innerHTML = '';
      return;
    }
    galeria.hidden = false;
    galeria.innerHTML = `
      <div class="sat2-gallery-head">
        <p class="sat2-section-title"><i data-lucide="satellite" aria-hidden="true"></i>Sistema Satelital Peruano</p>
        <span>${periodos.length} ${periodos.length === 1 ? 'imagen' : 'imágenes'}</span>
      </div>
      <div class="sat2-thumbs">
        ${periodos.map((p, i) => `
          <button type="button" class="sat2-thumb" data-index="${i}" title="Ver imagen ${esc(PERUSAT.nombre)} del ${esc(p.dateLabel)}">
            <img src="${esc(p.capture.thumb || p.capture.src)}" alt="" loading="lazy">
            <span>${esc(p.dateLabel)}</span>
          </button>`).join('')}
      </div>
      <p class="sat2-gallery-note">Imágenes ${esc(PERUSAT.nombre)} de la obra. Selecciona una para verla en el visor.</p>`;
    galeria.querySelectorAll('.sat2-thumb').forEach((boton) => {
      boton.addEventListener('click', () => {
        const indice = Number(boton.dataset.index);
        if (satelliteProvider !== 'perusat') window.switchSatelliteProvider('perusat');
        activateSatellitePeriod(indice, true);
      });
    });
  }

  window.openSatelliteModal = async function openSatelliteModalV2(work) {
    ocultarPeruSat();
    botonPeru.classList.remove('active');
    const resultado = originalOpen(work);

    const panel = window.GFPPanelObra;
    const titulo = q('#satellite-title');
    if (titulo && panel) titulo.textContent = panel.tituloLegible(work);
    const ubicacion = [work.region, work.provincia, work.distrito].filter(Boolean)
      .map((t) => (panel ? panel.nombreLegible(t) : t)).join(' · ');
    chips.innerHTML = [
      codigoDe(work) ? `<li><span>Código INFOBRAS</span> ${esc(codigoDe(work))}</li>` : '',
      work.facts?.CUI ? `<li><span>CUI</span> ${esc(work.facts.CUI)}</li>` : '',
      ubicacion ? `<li class="sat2-chip-place"><i data-lucide="map-pin" aria-hidden="true"></i>${esc(ubicacion)}</li>` : ''
    ].join('');
    estado.innerHTML = panel ? panel.resumenHTML(work) : '';
    estado.hidden = !estado.innerHTML.trim();

    const periodos = periodosPeruSat(work);
    botonPeru.hidden = !periodos.length;
    pintarGaleria(work, periodos);
    modal.classList.toggle('sat2-has-perusat', periodos.length > 0);
    if (window.lucide) window.lucide.createIcons();
    return resultado;
  };
})();
