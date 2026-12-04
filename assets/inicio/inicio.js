(() => {
  'use strict';
  const hero = document.querySelector('.hero');
  const header = document.querySelector('.gfp-header');
  const mapNotes = [...document.querySelector('.hero-map').children].filter(element => !element.classList.contains('map-stage'));
  function sizeHero() {
    hero.style.setProperty('--hero-header-height', Math.ceil(header.getBoundingClientRect().height) + 'px');
    hero.style.setProperty('--hero-map-notes-height', Math.ceil(mapNotes.reduce((height, element) => height + element.getBoundingClientRect().height, 2)) + 'px');
  }
  sizeHero();
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(sizeHero);
    [header, ...mapNotes].forEach(element => observer.observe(element));
  }
  window.addEventListener('resize', sizeHero, {passive:true});
  if (document.fonts) document.fonts.ready.then(sizeHero);

  async function renderPreviewMap() {
    if (!window.L) throw new Error('map-library-unavailable');
    const element = document.getElementById('preview-map');
    const [data, boundaries] = await Promise.all([
      fetch('assets/inicio/mapa-obras.json').then(response => {if (!response.ok) throw new Error('map-data'); return response.json();}),
      fetch('assets/peru-departamentos.geojson').then(response => {if (!response.ok) throw new Error('map-boundaries'); return response.json();})
    ]);
    const map = L.map(element, {zoomControl:false, scrollWheelZoom:false, dragging:!L.Browser.mobile, preferCanvas:true, maxZoom:11, zoomSnap:.25, zoomDelta:.5});
    const tiles = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {attribution:'Tiles Esri, Maxar, Earthstar Geographics', maxZoom:17, minZoom:3});
    tiles.on('load', () => document.querySelector('.map-fallback').classList.add('map-ready'));
    tiles.addTo(map);
    L.control.zoom({position:'bottomright'}).addTo(map);
    L.geoJSON(boundaries, {style:{color:'#eef7f7',weight:.8,opacity:.7,fillOpacity:0,dashArray:'3 4'},interactive:false}).addTo(map);
    const colors = p => p <= 30 ? '#5f8f7a' : p <= 50 ? '#eab308' : p <= 80 ? '#f97316' : '#b91c1c';
    const renderer = L.canvas({padding:.2});
    // Detalle de cada obra (nombre, región, monto, avance). Se descarga solo al
    // abrir el primer popup; se genera con scripts/build-mapa-inicio.mjs.
    let detalle = null;
    let cargaDetalle = null;
    const cargarDetalle = () => cargaDetalle || (cargaDetalle = fetch('assets/inicio/mapa-obras-detalle.json')
      .then(response => {if (!response.ok) throw new Error('map-detail'); return response.json();})
      .then(json => {detalle = json.obras || {}; return detalle;})
      .catch(() => {cargaDetalle = null; return null;}));
    const riesgo = p => p <= 30 ? 'Riesgo bajo' : p <= 50 ? 'Riesgo moderado' : p <= 80 ? 'Riesgo alto' : 'Riesgo muy alto';
    const entero = new Intl.NumberFormat('es-PE', {maximumFractionDigits:0});
    const decimal = new Intl.NumberFormat('es-PE', {maximumFractionDigits:2});
    const soles = m => m >= 1 ? `S/ ${decimal.format(m)} mill.` : `S/ ${entero.format(Math.round(Math.max(0, m) * 1e6))}`;
    const nodo = (tag, className, text) => {const el = document.createElement(tag); if (className) el.className = className; if (text !== undefined) el.textContent = text; return el;};

    function contenidoPopup(id, probability) {
      const info = detalle && detalle[id];
      const box = nodo('div', 'obra-popup');
      box.style.setProperty('--riesgo', colors(probability));
      if (info) {
        const [nombre, region, nivel] = info;
        box.append(nodo('p', 'obra-popup-meta', [region, nivel].filter(Boolean).join(' · ')));
        box.append(nodo('p', 'obra-popup-nombre', nombre));
      } else if (cargaDetalle) {
        box.append(nodo('p', 'obra-popup-meta', 'Cargando datos de la obra…'));
      }
      const fila = nodo('div', 'obra-popup-riesgo');
      fila.append(nodo('strong', '', `${Math.round(probability)}%`), nodo('span', 'obra-popup-badge', riesgo(probability)));
      box.append(fila, nodo('p', 'obra-popup-caption', 'Probabilidad estimada de paralización'));
      if (info) {
        const [, , , monto, fisico, financiero] = info;
        const datos = [];
        if (Number.isFinite(monto)) datos.push(['Monto', soles(monto)]);
        if (Number.isFinite(fisico)) datos.push(['Avance físico', `${decimal.format(fisico)}%`]);
        if (Number.isFinite(financiero)) datos.push(['Avance financiero', `${decimal.format(financiero)}%`]);
        if (datos.length) {
          const lista = nodo('dl', 'obra-popup-datos');
          for (const [etiqueta, valor] of datos) {
            const item = nodo('div');
            item.append(nodo('dt', '', etiqueta), nodo('dd', '', valor));
            lista.append(item);
          }
          box.append(lista);
        }
      }
      const link = nodo('a', 'obra-popup-link', 'Ver ficha completa');
      link.href = 'alertas/?v=20261204-tour-live2&obra=' + encodeURIComponent(id);
      box.append(link);
      return box;
    }

    [...data.points].sort((a,b)=>a[3]-b[3]).forEach(([id,lat,lng,probability]) => {
      const marker = L.circleMarker([lat,lng], {renderer,radius:probability>80?3.9:3.1,fillColor:colors(probability),fillOpacity:.94,color:'#fff',weight:.65,opacity:.9});
      marker.bindPopup(() => contenidoPopup(id, probability), {closeButton:true,autoPan:true,minWidth:240,maxWidth:290}).addTo(map);
      marker.on('popupopen', event => {
        if (detalle) return;
        const popup = event.popup;
        const carga = cargarDetalle();
        popup.setContent(contenidoPopup(id, probability));
        carga.then(() => { if (popup.isOpen()) popup.setContent(contenidoPopup(id, probability)); });
      });
    });
    const bounds = L.geoJSON(boundaries).getBounds();
    function fitMap() {map.invalidateSize();map.fitBounds(bounds,{padding:[16,15],animate:false});}
    fitMap();
    if ('ResizeObserver' in window) new ResizeObserver(fitMap).observe(element);
  }
  renderPreviewMap().catch(() => {
    document.getElementById('preview-map').hidden = true;
    document.getElementById('map-prompt').textContent = 'Explora el mapa completo desde el aplicativo.';
  });

  // Mantiene el protocolo de altura utilizado por la página anfitriona.
  if (window.parent !== window) {
    const reportHostRoute = () => window.parent.postMessage({type:'gfpsubnacional:route',section:'inicio'}, 'https://www.gfpsubnacional.pe');
    window.addEventListener('pageshow', reportHostRoute);
    reportHostRoute();
    let timer = 0, previousHeight = 0;
    const reportHeight = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const height = Math.ceil(Math.max(document.documentElement.scrollHeight,document.body.scrollHeight));
        if (height === previousHeight) return;
        previousHeight = height;
        window.parent.postMessage({type:'gfpsubnacional:iframe-resize',height}, 'https://www.gfpsubnacional.pe');
      },100);
    };
    if ('ResizeObserver' in window) new ResizeObserver(reportHeight).observe(document.body);
    window.addEventListener('load', reportHeight, {once:true});
    window.addEventListener('resize', reportHeight, {passive:true});
    reportHeight();
  }
})();
