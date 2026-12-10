// Genera assets/inicio/mapa-obras-detalle.json para el popup del mapa de la portada.
// Uso: node scripts/build-mapa-inicio.mjs
// Debe regenerarse cada vez que se actualice assets/obras-modelo-noviembre-2026.js.
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import vm from 'node:vm';

const root = fileURLToPath(new URL('../', import.meta.url));
const fuente = 'assets/obras-modelo-noviembre-2026.js';
const contexto = {window: {}};
vm.runInNewContext(readFileSync(join(root, fuente), 'utf8'), contexto);
const obras = contexto.window.OBRAS_MODELO_NOVIEMBRE_DATA;
if (!obras) throw new Error(`No se encontró OBRAS_MODELO_NOVIEMBRE_DATA en ${fuente}`);

// Mismas reglas de texto que assets/panel-obra.js (mantener ambas en sincronía).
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
const sinTildes = (t) => [...t].map((c) => (c === 'Ñ' || c === 'ñ') ? c : c.normalize('NFD').replace(/[̀-ͯ]/g, '')).join('');
const escRegex = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function repararEnie(texto, work) {
  let resultado = texto;
  const lugares = [work.region, work.provincia, work.distrito].filter((l) => /ñ/i.test(l || ''));
  const palabras = [...new Set([...lugares.map((l) => sinTildes(l.toUpperCase())), ...PALABRAS_CON_ENIE])].sort((a, b) => b.length - a.length);
  for (const correcta of palabras) {
    const patron = new RegExp(`(?<![${LETRA}])${escRegex(correcta.replace(/Ñ/g, ' '))}(?![${LETRA}])`, 'g');
    resultado = resultado.replace(patron, correcta);
  }
  return resultado;
}

function nombreLegible(texto) {
  const base = String(texto || '').replace(/\s+/g, ' ').trim()
    .replace(/\bI\s?E\b/g, 'I.E.').replace(/\bII\s?EE\b/g, 'II.EE.').replace(/\bN\s?(?=\d)/g, 'N° ');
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

// El popup muestra hasta 3 líneas; el nombre completo está en la ficha del dashboard.
function recortar(texto, max = 150) {
  if (texto.length <= max) return texto;
  const corte = texto.slice(0, max);
  return corte.slice(0, corte.lastIndexOf(' ')).replace(/[\s,;:.-]+$/, '') + '…';
}

const redondear = (n, d) => Number.isFinite(n) ? Number(n.toFixed(d)) : null;
const detalle = {};
for (const [id, work] of Object.entries(obras)) {
  if (work.universo !== 'modelo') continue;
  const fisico = parseFloat(String(work.facts?.['Avance físico'] || '').replace(',', '.'));
  const financiero = work.cost > 0 && Number.isFinite(work.saldo)
    ? Math.min(100, Math.max(0, (1 - work.saldo / work.cost) * 100)) : null;
  detalle[id] = [
    recortar(nombreLegible(repararEnie(work.title || '', work))),
    work.region ? nombreLegible(work.region) : '',
    work.nivel || '',
    redondear(work.cost, 2),
    Number.isFinite(fisico) ? redondear(Math.min(100, Math.max(0, fisico)), 1) : null,
    redondear(financiero, 1)
  ];
}

const salida = {
  source: 'obras-modelo-noviembre-2026.js',
  fields: ['nombre', 'region', 'nivel', 'monto_millones', 'avance_fisico', 'avance_financiero_estimado'],
  count: Object.keys(detalle).length,
  obras: detalle
};
writeFileSync(join(root, 'assets/inicio/mapa-obras-detalle.json'), JSON.stringify(salida));
console.log(`mapa-obras-detalle.json: ${salida.count} obras.`);
