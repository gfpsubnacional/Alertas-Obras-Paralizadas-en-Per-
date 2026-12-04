import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

// Commit these static entry pages: GitHub Pages needs no build step or runtime router.
const root = fileURLToPath(new URL('../', import.meta.url));
const fragments = {
  header: readFileSync(join(root, 'partials/institution-header.html'), 'utf8').trimEnd(),
  footer: readFileSync(join(root, 'partials/institution-footer.html'), 'utf8').trimEnd()
};
function institutionalBlock(html, name, anchor) {
  const block = `  <!-- institutional-${name}:start -->\n${fragments[name]}\n  <!-- institutional-${name}:end -->\n`;
  const pattern = new RegExp(`  <!-- institutional-${name}:start -->[\\s\\S]*?  <!-- institutional-${name}:end -->\\n?`);
  if (pattern.test(html)) return html.replace(pattern, block);
  if (!html.includes(anchor)) throw new Error(`Missing ${name} insertion point`);
  return html.replace(anchor, block + anchor);
}
for (const name of ['index.html', 'aplicativo.html']) {
  let html = readFileSync(join(root, name), 'utf8');
  html = institutionalBlock(html, 'header', '  <header class="gfp-header">');
  html = institutionalBlock(html, 'footer', '  <script src="https://unpkg.com/leaflet');
  writeFileSync(join(root, name), html);
}
const template = readFileSync(join(root, 'aplicativo.html'), 'utf8');
for (const [viewer, title] of [
  ['alertas', 'Alertas Tempranas de Obras Públicas Paralizadas en el Perú'],
  ['paralizadas', 'Obras Públicas Paralizadas en el Perú']
]) {
  const page = template
    .replace('<html lang="es">', `<html lang="es" data-viewer="${viewer}">`)
    .replace('<head>', '<head>\n  <base href="../">')
    .replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
    .replace(/<h1 class="gfp-header-title">.*?<\/h1>/, `<h1 class="gfp-header-title">${title}</h1>`);
  mkdirSync(join(root, viewer), {recursive: true});
  writeFileSync(join(root, viewer, 'index.html'), page);
}
console.log('Generated independent /alertas/ and /paralizadas/ viewers.');
