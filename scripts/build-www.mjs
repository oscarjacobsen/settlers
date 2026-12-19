// Lager www/ (nettfilene som pakkes inn i Android-/iOS-appen)
import { rmSync, mkdirSync, cpSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
const out = 'www';
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const f of ['index.html', 'manifest.webmanifest', 'css', 'js', 'vendor', 'icons']) cpSync(f, `${out}/${f}`, { recursive: true });
const ver = process.env.APP_VERSION || 'dev';
const html = readFileSync(`${out}/index.html`, 'utf8').replace('name="app-version" content="dev"', `name="app-version" content="${ver}"`);
// Versjon i adressen til moduler og stilark (som på nettsiden), så appens WebView aldri bruker gamle filer etter en oppdatering
const v = encodeURIComponent(ver);
writeFileSync(`${out}/index.html`, html.replace('js/main.js"', `js/main.js?v=${v}"`).replace('css/style.css"', `css/style.css?v=${v}"`));
for (const f of readdirSync(`${out}/js`).filter((f) => f.endsWith('.js'))) {
  const p = `${out}/js/${f}`;
  writeFileSync(p, readFileSync(p, 'utf8').replace(/from '\.\/([a-z]+)\.js'/g, `from './$1.js?v=${v}'`));
}
console.log('www/ klar, versjon', ver);
