/*
 * Panel de obra (v2) para los visores de alertas del modelo y de obras paralizadas.
 *
 * Se carga después del script principal de aplicativo.html y reemplaza el
 * contenido del panel de cada obra. En alertas destaca la probabilidad estimada;
 * en obras paralizadas, el tiempo paralizado, la causa y la priorización. Para
 * volver al diseño anterior basta con quitar las dos líneas que cargan
 * panel-obra.css y panel-obra.js.
 */
(() => {
  'use strict';

  // Depende de estas variables globales de aplicativo.html. Si alguna cambia de
  // nombre, el panel original sigue funcionando y se avisa en la consola.
  const requeridas = {
    openMapPopup: typeof openMapPopup, workData: typeof workData, mapPopup: typeof mapPopup,
    mapPopupClose: typeof mapPopupClose, leafletMap: typeof leafletMap,
    probabilityColors: typeof probabilityColors, getProbabilityBand: typeof getProbabilityBand,
    activePopupWork: typeof activePopupWork
  };
  const faltan = Object.entries(requeridas).filter(([, tipo]) => tipo === 'undefined').map(([nombre]) => nombre);
  if (faltan.length) {
    console.warn('[panel-obra] Se mantiene el panel original. Falta:', faltan.join(', '));
    return;
  }

  const CONFIG = {
    baseModelo: 'noviembre de 2026',
    corteParalizadas: 'noviembre de 2026',
    priorizacion: {
      reactivacion: 'Obra a reactivar (Ley 31589)',
      fen: 'Reactivación por Fenómeno El Niño',
      mayor_costo: 'Entre las de mayor costo actualizado'
    },
    colorParalizada: '#b91c1c',
    // Diferencia (en puntos) entre avance financiero estimado y avance físico
    // a partir de la cual el bloque de avance se muestra como alerta.
    brechaAlerta: 40,
    etiquetasRiesgo: {
      'hasta-30': 'Riesgo bajo',
      '30-50': 'Riesgo moderado',
      '50-80': 'Riesgo alto',
      'mas-80': 'Riesgo muy alto'
    },
    tramos: [['hasta-30', 0, 30], ['30-50', 30, 50], ['50-80', 50, 80], ['mas-80', 80, 100]]
  };

  // Palabras cuya "Ñ" llegó como espacio en los nombres de obra (ej. "CA ETE").
  const PALABRAS_CON_ENIE = [
    'ACOMPAÑAMIENTO', 'BAÑOS', 'CABAÑA', 'CAMPIÑA', 'CAÑETE', 'COMPAÑIA', 'DISEÑO',
    'ENSEÑANZA', 'ESPAÑA', 'MARAÑON', 'MONTAÑA', 'MUÑOZ', 'NIÑAS', 'NIÑOS', 'NIÑA',
    'NIÑO', 'NUÑEZ', 'PARIÑAS', 'PEQUEÑA', 'PEQUEÑO', 'PEÑA', 'PIÑAS', 'QUIÑOTA',
    'SEÑALES', 'SEÑALIZACION', 'SEÑORA', 'SEÑOR', 'ZAÑA'
  ];
  const CONECTORES = new Set(['a', 'al', 'con', 'de', 'del', 'desde', 'e', 'el', 'en', 'entre', 'hacia', 'la', 'las', 'lo', 'los', 'o', 'para', 'por', 'sin', 'su', 'sus', 'u', 'y']);
  const SIGLAS = new Set(['CEBA', 'CETPRO', 'EBA', 'EBR', 'EPS', 'GORE', 'I.E.', 'IEI', 'IESTP', 'II.EE.', 'MINSA', 'PNP', 'PRONOEI', 'PTAR', 'SAC', 'UGEL', 'UNSAAC', 'SENASA', 'ESSALUD']);
  const ROMANO = /^(I{1,3}|IV|VI{0,3}|IX|XI{0,3})$/;
  const LETRA = 'A-ZÁÉÍÓÚÜÑ';

  const originalOpen = openMapPopup;
  const fmtEntero = new Intl.NumberFormat('es-PE', {maximumFractionDigits: 0});
  const fmtMillones = new Intl.NumberFormat('es-PE', {maximumFractionDigits: 2});
  const fmtPorcentaje = new Intl.NumberFormat('es-PE', {maximumFractionDigits: 1});

  let selectionRing = null;
  let lastFocus = null;
  let panTimer = 0;
  const ringRenderer = typeof L !== 'undefined' ? L.svg({padding: 0.5}) : null;

  // ---------- utilidades ----------
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const isUrl = (value) => typeof value === 'string' && /^https?:\/\//i.test(value);
  const sinTildes = (text) => [...text].map((c) => (c === 'Ñ' || c === 'ñ') ? c : c.normalize('NFD').replace(/[̀-ͯ]/g, '')).join('');
  const escRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function repararEnie(texto, work) {
    let resultado = texto;
    const lugares = [work.region, work.provincia, work.distrito].filter((l) => /ñ/i.test(l || ''));
    const palabras = [...new Set([...lugares.map((l) => sinTildes(l.toUpperCase())), ...PALABRAS_CON_ENIE])]
      .sort((a, b) => b.length - a.length);
    for (const correcta of palabras) {
      const rota = correcta.replace(/Ñ/g, ' ');
      const patron = new RegExp(`(?<![${LETRA}])${escRegex(rota)}(?![${LETRA}])`, 'g');
      resultado = resultado.replace(patron, correcta);
    }
    return resultado;
  }

  // "MEJORAMIENTO DE LA I E N 7074" -> "Mejoramiento de la I.E. N° 7074"
  function nombreLegible(texto) {
    const base = String(texto || '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\bI\s?E\b/g, 'I.E.')
      .replace(/\bII\s?EE\b/g, 'II.EE.')
      .replace(/\bN\s?(?=\d)/g, 'N° ');
    return base.split(' ').map((palabra, i) => {
      const mayus = palabra.toUpperCase();
      if (SIGLAS.has(mayus) || ROMANO.test(mayus) || /\d/.test(palabra)) return mayus;
      const minus = palabra.toLocaleLowerCase('es-PE');
      if (i > 0 && CONECTORES.has(minus)) return minus;
      return minus.replace(/^([("«“]?)(\p{L})/u, (_, signo, letra) => signo + letra.toLocaleUpperCase('es-PE'));
    }).join(' ')
      // "Chachapoyas-bongara" -> "Chachapoyas-Bongara"
      .replace(/(\p{L})([-/])(\p{Ll})/gu, (_, antes, signo, letra) => antes + signo + letra.toLocaleUpperCase('es-PE'));
  }

  function soles(millones) {
    if (!Number.isFinite(millones)) return null;
    const valor = Math.max(0, millones);
    return valor >= 1 ? `S/ ${fmtMillones.format(valor)} mill.` : `S/ ${fmtEntero.format(Math.round(valor * 1e6))}`;
  }

  function porcentajeDe(texto) {
    const valor = parseFloat(String(texto || '').replace(',', '.'));
    return Number.isFinite(valor) ? Math.min(100, Math.max(0, valor)) : null;
  }

  function avanceFinanciero(work) {
    if (!(work.cost > 0) || !Number.isFinite(work.saldo)) return null;
    return Math.min(100, Math.max(0, (1 - work.saldo / work.cost) * 100));
  }

  // ---------- bloques del panel ----------
  function bloqueRiesgo(probabilidad) {
    const pct = Math.round(probabilidad * 100);
    const tramo = getProbabilityBand(probabilidad);
    const color = probabilityColors[tramo] || '#667085';
    const etiqueta = CONFIG.etiquetasRiesgo[tramo] || 'Sin dato';
    const segmentos = CONFIG.tramos.map(([key, desde, hasta]) =>
      `<span class="mp2-scale-seg" style="flex:${hasta - desde};background:${probabilityColors[key]}"></span>`).join('');
    const marcas = [0, 30, 50, 80, 100].map((v) => `<span style="left:${v}%">${v === 100 ? '100%' : v}</span>`).join('');
    const detalle = fmtPorcentaje.format(probabilidad * 100);
    return `
      <section class="mp2-risk" style="--mp2-risk:${color}" aria-label="Probabilidad estimada de paralización: ${detalle}%, ${etiqueta.toLowerCase()}">
        <div class="mp2-risk-top">
          <strong class="mp2-risk-value" title="${detalle}%">${pct}%</strong>
          <span class="mp2-risk-badge">${etiqueta}</span>
        </div>
        <p class="mp2-caption">Probabilidad estimada de paralización</p>
        <div class="mp2-scale" aria-hidden="true">${segmentos}<i class="mp2-scale-mark" style="left:${Math.min(100, Math.max(0, probabilidad * 100))}%"></i></div>
        <div class="mp2-scale-ticks" aria-hidden="true">${marcas}</div>
      </section>`;
  }

  // ---------- bloques para obras paralizadas ----------
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];

  function duracion(meses) {
    if (meses < 12) return `${meses} ${meses === 1 ? 'mes' : 'meses'}`;
    const anios = Math.floor(meses / 12);
    const resto = meses % 12;
    const textoAnios = `${anios} ${anios === 1 ? 'año' : 'años'}`;
    return resto ? `${textoAnios} y ${resto} ${resto === 1 ? 'mes' : 'meses'}` : textoAnios;
  }

  // Única fuente del tiempo de paralización: la base oficial del corte
  // (fecha_inicio_max_interrupcion y "Tiempo paralizado" al día de corte).
  // El popup y el visor satelital la muestran igual.
  function datosParalizacion(work) {
    const texto = String(work.facts?.['Tiempo paralizado'] || '');
    const match = texto.match(/^(\d+)\s+mes(?:es)?\s+al\s+(\d{2}\/\d{2}\/\d{4})/);
    const inicio = /^\d{4}-\d{2}/.test(work.fecha_inicio_max_interrupcion || '') ? work.fecha_inicio_max_interrupcion : null;
    return {
      texto,
      meses: match ? Number(match[1]) : null,
      corte: match ? match[2] : null,
      desde: inicio ? `${MESES[Number(inicio.slice(5, 7)) - 1]} ${inicio.slice(0, 4)}` : null
    };
  }

  function bloqueParalizacion(work) {
    const {texto, meses: mesesBase, corte, desde} = datosParalizacion(work);
    const match = mesesBase !== null;
    if (!match) {
      return `
        <section class="mp2-risk mp2-stop" style="--mp2-risk:${CONFIG.colorParalizada}">
          <div class="mp2-risk-top">
            <strong class="mp2-risk-value mp2-stop-na">Sin fecha</strong>
            <span class="mp2-risk-badge">Obra paralizada</span>
          </div>
          <p class="mp2-caption">No hay fecha de paralización registrada para calcular el tiempo.</p>
        </section>`;
    }
    const meses = mesesBase;
    const detalle = [meses >= 12 ? duracion(meses) : null, desde ? `desde ${desde}` : null, `al ${corte}`].filter(Boolean).join(' · ');
    return `
      <section class="mp2-risk mp2-stop" style="--mp2-risk:${CONFIG.colorParalizada}" aria-label="Tiempo paralizado: ${esc(texto)}">
        <div class="mp2-risk-top">
          <strong class="mp2-risk-value">${fmtEntero.format(meses)} ${meses === 1 ? 'mes' : 'meses'}</strong>
          <span class="mp2-risk-badge">Paralizada</span>
        </div>
        <p class="mp2-caption">Tiempo paralizado${detalle ? ` · ${esc(detalle)}` : ''}</p>
      </section>`;
  }

  function bloqueCausa(work) {
    const causa = work.facts['Causal de paralización'] || work.causa;
    const etiquetas = (work.clasificaciones || []).map((c) => CONFIG.priorizacion[c]).filter(Boolean);
    if (!causa && !etiquetas.length) return '';
    const sustento = work.facts['Sustento documental']
      ? `<details class="mp2-evidence"><summary>Sustento documental</summary><p>${esc(work.facts['Sustento documental'])}</p></details>` : '';
    return `
      <section class="mp2-cause">
        ${causa ? `<p class="mp2-cause-label">Causa principal</p><p class="mp2-cause-text">${esc(causa)}</p>` : ''}
        ${work.subcausa_paralizacion ? `<p class="mp2-cause-sub">${esc(work.subcausa_paralizacion)}</p>` : ''}
        ${sustento}
        ${etiquetas.length ? `<ul class="mp2-tags" aria-label="Priorización">${etiquetas.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
      </section>`;
  }

  function filaAvance(etiqueta, valor) {
    if (valor === null) return `<span>${etiqueta}</span><span class="mp2-bar mp2-bar-empty"></span><span class="mp2-bar-value">N/D</span>`;
    return `<span>${etiqueta}</span><span class="mp2-bar" role="img" aria-label="${etiqueta}: ${fmtPorcentaje.format(valor)}%"><span style="width:${valor}%"></span></span><span class="mp2-bar-value">${fmtPorcentaje.format(valor)}%</span>`;
  }

  function bloqueAvance(work) {
    const financiero = avanceFinanciero(work);
    const fisico = porcentajeDe(work.facts['Avance físico']);
    if (financiero === null && fisico === null) return '';
    const alerta = financiero !== null && fisico !== null && financiero - fisico >= CONFIG.brechaAlerta;
    const titulo = alerta
      ? `<i data-lucide="triangle-alert" aria-hidden="true"></i> Gasto avanzado sin avance físico equivalente`
      : 'Avance de la obra';
    return `
      <section class="mp2-progress${alerta ? ' is-alert' : ''}">
        <p class="mp2-progress-title">${titulo}</p>
        <div class="mp2-bars">
          ${filaAvance('Financiero', financiero)}
          ${filaAvance('Físico', fisico)}
        </div>
        <p class="mp2-note">Avance financiero estimado como (monto actualizado − saldo por ejecutar) ÷ monto actualizado.</p>
      </section>`;
  }

  function dato(etiqueta, valor, opciones = {}) {
    const vacio = valor === null || valor === undefined || valor === '' || valor === 'No disponible';
    const contenido = vacio ? '<span class="mp2-na">No disponible</span>' : esc(valor);
    const titulo = opciones.title ? ` title="${esc(opciones.title)}"` : '';
    const nota = opciones.nota ? `<small>${esc(opciones.nota)}</small>` : '';
    const color = opciones.color && !vacio ? `<i class="mp2-swatch" style="background:${opciones.color}" title="Color del rango de costo en el mapa" aria-hidden="true"></i>` : '';
    return `<div class="mp2-fact${opciones.ancho ? ' is-wide' : ''}"><dt>${etiqueta}</dt><dd${titulo}>${color}${contenido}${nota}</dd></div>`;
  }

  function bloqueDatos(work) {
    const f = work.facts;
    const ubicacion = [work.distrito, work.provincia].filter(Boolean).map(nombreLegible).join(', ');
    const poblacion = Number.isFinite(work.people) && work.people > 0 ? `${fmtEntero.format(work.people)} personas` : null;
    const fuenteUbicacion = f['Coordenadas'] || null;
    return `
      <dl class="mp2-facts">
        ${dato('Código INFOBRAS', f['Código Infobras'])}
        ${dato('CUI', f['CUI'] || work.investmentKey)}
        ${dato('Ubicación', ubicacion)}
        ${dato('Entidad', f['Entidad'] ? nombreLegible(f['Entidad']) : null)}
        ${dato('Monto actualizado', soles(work.cost), {title: f['Monto actualizado'], color: work.universo !== 'modelo' && typeof costColors === 'object' && typeof getCostClass === 'function' ? costColors[getCostClass(work.cost)] : null})}
        ${dato('Saldo por ejecutar', soles(work.saldo), {title: f['Saldo por ejecutar']})}
        ${dato('Población potencialmente afectada', poblacion)}
        ${dato('Nivel de gobierno', work.nivel)}
        ${dato('Fuente de ubicación', fuenteUbicacion, {ancho: true, nota: f['Precisión de ubicación']})}
      </dl>`;
  }

  function bloqueEnlaces(work) {
    const enlaces = [
      ['INFOBRAS', work.datos_obras_eje_info],
      ['Invierte.pe', work.datos_obras_eje_inver],
      ['SSI', work.datos_obras_eje_ssi]
    ].filter(([, url]) => isUrl(url));
    if (!enlaces.length) return '';
    return `
      <nav class="mp2-links" aria-label="Fichas oficiales de la obra">
        <span>Fichas oficiales:</span>
        ${enlaces.map(([nombre, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${nombre}<i data-lucide="external-link" aria-hidden="true"></i><span class="sr-only"> (abre en otra pestaña)</span></a>`).join('')}
      </nav>`;
  }

  // Funciones que reutiliza el visor satelital (assets/visor-satelital.js).
  window.GFPPanelObra = {
    nombreLegible,
    tituloLegible: (work) => nombreLegible(repararEnie(work.title || '', work)),
    datosParalizacion,
    duracion,
    resumenHTML: (work) => work.universo === 'modelo'
      ? (Number.isFinite(work.probabilidad_paralizacion) ? bloqueRiesgo(work.probabilidad_paralizacion) : '')
      : bloqueParalizacion(work) + bloqueCausa(work)
  };

  // ---------- contenedor ----------
  const body = document.createElement('div');
  body.className = 'mp2-body';
  mapPopup.append(body);
  mapPopup.setAttribute('role', 'dialog');
  mapPopup.setAttribute('aria-modal', 'false');
  mapPopup.removeAttribute('aria-live');

  const sheetToggle = document.createElement('button');
  sheetToggle.type = 'button';
  sheetToggle.className = 'mp2-grabber';
  sheetToggle.setAttribute('aria-label', 'Ampliar panel');
  sheetToggle.setAttribute('aria-expanded', 'false');
  sheetToggle.addEventListener('click', () => {
    const expandido = mapPopup.classList.toggle('mp2-expanded');
    sheetToggle.setAttribute('aria-expanded', String(expandido));
    sheetToggle.setAttribute('aria-label', expandido ? 'Reducir panel' : 'Ampliar panel');
  });

  // Botones que pertenecen al panel original y que el panel nuevo toma prestados.
  const filaOriginal = mapPopup.querySelector('.popup-action-row');
  const botonesPrestados = ['satellite-open', 'share-work'].map((id) => document.getElementById(id)).filter(Boolean);

  // Devuelve los botones y el cierre a su sitio original. Se llama antes de
  // redibujar (si no, innerHTML los sacaría del documento) y para las obras
  // paralizadas, que usan el panel original.
  function devolverPrestados() {
    if (filaOriginal) filaOriginal.append(...botonesPrestados);
    mapPopup.prepend(mapPopupClose);
  }

  function render(work) {
    devolverPrestados();
    const tituloOriginal = repararEnie(work.title || '', work);
    const titulo = nombreLegible(tituloOriginal);
    const meta = [work.region, work.nivel, work.sector].filter(Boolean).map(nombreLegible).join(' · ');
    const probabilidad = work.probabilidad_paralizacion;
    const esModelo = work.universo === 'modelo';
    const pie = esModelo
      ? `Base del modelo: ${CONFIG.baseModelo} · Ubicación referencial declarada por la entidad ejecutora.`
      : `Corte: ${CONFIG.corteParalizadas} · Fuente: INFOBRAS, Invierte.pe y SSI · Ubicación referencial.`;

    body.innerHTML = `
      <header class="mp2-head">
        <div class="mp2-head-row">
          <p class="mp2-meta">${esc(meta)}</p>
          <span class="mp2-close-slot"></span>
        </div>
        <h4 class="mp2-title" id="mp2-title">${esc(titulo)}</h4>
        <button type="button" class="mp2-title-toggle" aria-controls="mp2-title" aria-expanded="false" hidden>Ver nombre completo</button>
      </header>
      ${esModelo
        ? (Number.isFinite(probabilidad) ? bloqueRiesgo(probabilidad) : '')
        : bloqueParalizacion(work) + bloqueCausa(work)}
      ${bloqueAvance(work)}
      ${bloqueDatos(work)}
      ${bloqueEnlaces(work)}
      <div class="mp2-actions"></div>
      <p class="mp2-footer">${pie}</p>`;

    body.prepend(sheetToggle);
    body.querySelector('.mp2-close-slot').append(mapPopupClose);
    body.querySelector('.mp2-actions').append(...botonesPrestados);

    const tituloEl = body.querySelector('.mp2-title');
    const toggle = body.querySelector('.mp2-title-toggle');
    requestAnimationFrame(() => {
      if (tituloEl.scrollHeight > tituloEl.clientHeight + 2) toggle.hidden = false;
    });
    toggle.addEventListener('click', () => {
      const abierto = tituloEl.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', String(abierto));
      toggle.textContent = abierto ? 'Ver menos' : 'Ver nombre completo';
    });

    if (window.lucide) window.lucide.createIcons();
    body.scrollTop = 0;
  }

  // ---------- mapa: marcar la obra y dejarla visible ----------
  function marcarObra(work) {
    quitarMarca();
    if (!ringRenderer || !window.OBRAS_INDICADORES.hasCoordinates(work)) return;
    // Doble anillo (blanco + azul) para que se vea sobre satélite, relieve o calles.
    const comun = {renderer: ringRenderer, fill: false, interactive: false, className: 'mp2-ring'};
    selectionRing = L.layerGroup([
      L.circleMarker(work.latlng, {...comun, radius: 15, color: '#152c53', weight: 2.5, opacity: 0.95}),
      L.circleMarker(work.latlng, {...comun, radius: 12, color: '#ffffff', weight: 3, opacity: 1})
    ]).addTo(leafletMap);
  }

  function quitarMarca() {
    if (selectionRing) selectionRing.remove();
    selectionRing = null;
  }

  function mantenerVisible(work) {
    if (!window.OBRAS_INDICADORES.hasCoordinates(work)) return;
    const mapa = leafletMap.getContainer().getBoundingClientRect();
    const panel = mapPopup.getBoundingClientRect();
    if (!panel.width || !mapa.width) return;
    const punto = leafletMap.latLngToContainerPoint(work.latlng);
    const esHojaInferior = panel.width >= mapa.width - 24;
    const zona = esHojaInferior
      ? {x0: 0, y0: 0, x1: mapa.width, y1: Math.max(80, panel.top - mapa.top)}
      : {x0: 0, y0: 0, x1: Math.max(80, panel.left - mapa.left), y1: mapa.height};
    const margen = 40;
    const dentro = punto.x > zona.x0 + margen && punto.x < zona.x1 - margen && punto.y > zona.y0 + margen && punto.y < zona.y1 - margen;
    if (dentro) return;
    const objetivo = {x: (zona.x0 + zona.x1) / 2, y: (zona.y0 + zona.y1) / 2};
    leafletMap.panBy([punto.x - objetivo.x, punto.y - objetivo.y], {animate: true, duration: 0.35});
  }

  // ---------- reemplazo de openMapPopup ----------
  window.openMapPopup = function openMapPopupV2(workKey) {
    const work = workData[workKey];
    if (!mapPopup.contains(document.activeElement)) lastFocus = document.activeElement;
    originalOpen(workKey);
    if (!work) return;

    render(work);
    mapPopup.classList.add('mp2');
    mapPopup.classList.remove('mp2-expanded');
    sheetToggle.setAttribute('aria-expanded', 'false');
    mapPopup.setAttribute('aria-labelledby', 'mp2-title');
    marcarObra(work);
    // Lleva el foco al panel, salvo durante el tour guiado (que maneja su propio foco).
    requestAnimationFrame(() => {
      if (!document.querySelector('.driver-popover')) mapPopupClose.focus({preventScroll: true});
    });
    // Espera a que el panel termine de acomodarse (en celular el mapa crece y
    // la hoja inferior se anima) antes de mover el mapa.
    clearTimeout(panTimer);
    panTimer = setTimeout(() => {
      if (activePopupWork !== workKey) return;
      leafletMap.invalidateSize({pan: false});
      mantenerVisible(work);
    }, 260);
  };

  // Al cerrar el panel (con cualquier método) se quita la marca y vuelve el foco.
  // Solo actúa al pasar de abierto a cerrado. No modifica la clase del panel aquí:
  // classList.remove() registra un cambio aunque la clase no exista y eso
  // volvería a disparar este observador en bucle.
  let estabaAbierto = mapPopup.classList.contains('active');
  new MutationObserver(() => {
    const abierto = mapPopup.classList.contains('active');
    if (abierto === estabaAbierto) return;
    estabaAbierto = abierto;
    if (abierto) return;
    quitarMarca();
    clearTimeout(panTimer);
    if (lastFocus && document.contains(lastFocus) && mapPopup.contains(document.activeElement)) {
      lastFocus.focus({preventScroll: true});
    }
  }).observe(mapPopup, {attributes: true, attributeFilter: ['class']});

  // La tecla Esc ya la maneja aplicativo.html (cierra panel, satélite y compartir).
  mapPopupClose.innerHTML = '<span aria-hidden="true">×</span>';
})();
