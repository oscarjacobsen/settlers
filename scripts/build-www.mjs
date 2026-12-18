// Lager www/ (nettfilene som pakkes inn i Android-/iOS-appen)
import { rmSync, mkdirSync, cpSync, readFileSync, writeFileSync } from 'node:fs';
const out = 'www';
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const f of ['index.html', 'manifest.webmanifest', 'css', 'js', 'vendor', 'icons']) cpSync(f, `${out}/${f}`, { recursive: true });
const ver = process.env.APP_VERSION || 'dev';
const html = readFileSync(`${out}/index.html`, 'utf8').replace('name="app-version" content="dev"', `name="app-version" content="${ver}"`);
writeFileSync(`${out}/index.html`, html);
console.log('www/ klar, versjon', ver);
