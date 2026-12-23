/**
 * Inyecta los tags PWA en dist/index.html después de `expo export -p web`.
 *
 * Con `web.output: "single"` Expo genera un index.html propio e ignora
 * `app/+html.tsx`, así que el manifest, los meta de instalación y el registro
 * del service worker se añaden aquí. Idempotente.
 */
const fs = require('fs');
const path = require('path');

const INDEX = path.join(__dirname, '..', 'dist', 'index.html');
const MARKER = '<!-- pwa:injected -->';

// Dominio real de producción (ver README.md §Deploy) -- lo necesita la
// canonical y las OG/Twitter tags (tienen que ser absolutas, no relativas).
const SITE_URL = 'https://money.wxlter.dev';
const SITE_TITLE = 'porksupuesto -- presupuesto personal y compartido';
const SITE_DESCRIPTION =
  'Presupuesto que te va a ayudar a ahorrar de verdad: efectivo, tarjetas y cuotas a la vez, ' +
  'en varias carteras y monedas. Compartido si querés, con IA para cargar por voz o chat.';

// `expo export` no pone <title>/<meta description>/OG -- esto es lo único
// que ve un link preview (Slack/WhatsApp/Twitter) o un crawler que no
// ejecuta JS, porque `web.output: "single"` es una sola pantalla estática
// para toda la SPA (la landing pisa el <title> en runtime para el buscador
// que sí ejecuta JS, ver `LandingScreen`, pero eso no ayuda a un preview
// social). Reemplaza cualquier <title> que haya puesto Expo, no lo agrega
// duplicado.
const SEO_TAGS = `
    ${MARKER}
    <meta name="description" content="${SITE_DESCRIPTION}" />
    <link rel="canonical" href="${SITE_URL}/" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${SITE_URL}/" />
    <meta property="og:title" content="${SITE_TITLE}" />
    <meta property="og:description" content="${SITE_DESCRIPTION}" />
    <meta property="og:image" content="${SITE_URL}/icon-512.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${SITE_TITLE}" />
    <meta name="twitter:description" content="${SITE_DESCRIPTION}" />
    <meta name="twitter:image" content="${SITE_URL}/icon-512.png" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <meta name="theme-color" content="#111111" />
    <meta name="color-scheme" content="dark light" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="Budget" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <link rel="apple-touch-icon" href="/icon-192.png" />
`;

const SW_SCRIPT = `    <script>
      if ('serviceWorker' in navigator) {
        window.addEventListener('load', function () {
          navigator.serviceWorker.register('/sw.js').catch(function () {});
        });
      }
    </script>
`;

// Umami Cloud, sin cookies (ver `docs/backlog-nuevas-funciones.md` punto 4 y
// `src/lib/analytics.ts`). Vacío = no se inyecta nada -- la política de
// privacidad sigue siendo cierta tal cual está ("no usamos cookies ni
// rastreadores"). Va acá, no en `app/+html.tsx` (ver el comentario de arriba:
// con `web.output: "single"` ese archivo no tiene efecto), y se lee en build
// time porque este script corre después de `expo export`, no en el bundle.
const UMAMI_WEBSITE_ID = process.env.EXPO_PUBLIC_UMAMI_WEBSITE_ID;
const UMAMI_SCRIPT = UMAMI_WEBSITE_ID
  ? `    <script defer src="https://cloud.umami.is/script.js" data-website-id="${UMAMI_WEBSITE_ID}"></script>\n`
  : '';

// Expo exporta los assets que vienen de dependencias (las fuentes de
// `@expo-google-fonts/*`, los íconos de `expo-router`) a
// `dist/assets/node_modules/...`. Cloudflare Pages NO sube nada que coincida
// con `**/node_modules` (lista `IGNORE_LIST` del upload de wrangler), así que
// en producción esos archivos no existían: el rewrite SPA de `_redirects`
// respondía index.html con 200 y el navegador recibía HTML en vez de la
// fuente. Se mueven a `assets/vendor/` y se reescriben las rutas del bundle,
// que las trae como strings literales ("/assets/node_modules/...").
const NODE_MODULES_PREFIX = '/assets/node_modules/';
const VENDOR_PREFIX = '/assets/vendor/';

function relocateNodeModulesAssets() {
  const distDir = path.dirname(INDEX);
  const from = path.join(distDir, 'assets', 'node_modules');
  if (!fs.existsSync(from)) return;
  const to = path.join(distDir, 'assets', 'vendor');
  if (fs.existsSync(to)) {
    console.error('[pwa-postbuild] ya existe', to, '— no se pisa');
    process.exit(1);
  }
  fs.renameSync(from, to);

  const textFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(?:js|html|css|json)$/.test(entry.name)) textFiles.push(full);
    }
  };
  walk(distDir);

  let rewritten = 0;
  for (const file of textFiles) {
    const content = fs.readFileSync(file, 'utf8');
    if (!content.includes(NODE_MODULES_PREFIX)) continue;
    fs.writeFileSync(file, content.split(NODE_MODULES_PREFIX).join(VENDOR_PREFIX));
    rewritten++;
  }
  if (rewritten === 0) {
    // Se movió la carpeta pero nada la referenciaba con ese prefijo: el
    // formato del bundle cambió y las rutas quedarían rotas en silencio.
    console.error('[pwa-postbuild] se movió assets/node_modules pero no se reescribió ninguna ruta');
    process.exit(1);
  }
  console.log(`[pwa-postbuild] assets/node_modules → assets/vendor (${rewritten} archivos reescritos)`);
}

// `<link rel="preload">` por cada .ttf que empaquetó Expo: sin esto el
// navegador recién pide las fuentes cuando el bundle de JS (~3 MB) ya bajó,
// corrió y registró los `@font-face` -- y la app espera esas fuentes antes de
// mostrarse (ver `waitForWebFonts`). Así bajan en paralelo con el JS. La URL
// tiene que ser idéntica a la que usa `expo-font` (la ruta del archivo dentro
// de dist/) y llevar `crossorigin`: las fuentes siempre se piden en modo
// CORS, y un preload sin ese atributo no se reutiliza (se bajaría dos veces).
function fontPreloadTags() {
  const distDir = path.dirname(INDEX);
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.ttf')) found.push(full);
    }
  };
  const assetsDir = path.join(distDir, 'assets');
  if (fs.existsSync(assetsDir)) walk(assetsDir);
  return found
    .sort()
    .map((file) => '/' + path.relative(distDir, file).split(path.sep).join('/'))
    .map((href) => `    <link rel="preload" href="${href}" as="font" type="font/ttf" crossorigin />\n`)
    .join('');
}

// `CACHE` de sw.js tiene que cambiar en cada release (ver el comentario allá) y
// a mano se olvidaba: se quedó en 1.7.1 durante varias versiones.
function stampServiceWorkerVersion() {
  const file = path.join(path.dirname(INDEX), 'sw.js');
  const { version } = require('../package.json');
  const source = fs.readFileSync(file, 'utf8');
  const stamped = source.replace(/const CACHE = 'budget-v[^']*';/, `const CACHE = 'budget-v${version}';`);
  if (!stamped.includes(`'budget-v${version}'`)) {
    console.error('[pwa-postbuild] no se encontró CACHE en sw.js');
    process.exit(1);
  }
  fs.writeFileSync(file, stamped);
  console.log(`[pwa-postbuild] service worker: budget-v${version}`);
}

function main() {
  if (!fs.existsSync(INDEX)) {
    console.error('[pwa-postbuild] no existe', INDEX, '— ¿corriste expo export -p web?');
    process.exit(1);
  }
  let html = fs.readFileSync(INDEX, 'utf8');
  if (html.includes(MARKER)) {
    console.log('[pwa-postbuild] ya inyectado, nada que hacer.');
    return;
  }
  stampServiceWorkerVersion();
  relocateNodeModulesAssets();
  html = fs.readFileSync(INDEX, 'utf8');
  html = html.replace('<html lang="en">', '<html lang="es">');
  // El <title> que pone Expo por defecto no dice nada (ver README) -- se
  // reemplaza, no se duplica.
  html = html.replace(/<title>.*<\/title>/, `<title>${SITE_TITLE}</title>`);
  html = html.replace('</head>', SEO_TAGS + fontPreloadTags() + UMAMI_SCRIPT + '  </head>');
  html = html.replace('</body>', SW_SCRIPT + '  </body>');
  fs.writeFileSync(INDEX, html);
  console.log(
    '[pwa-postbuild] tags PWA inyectados en dist/index.html'
      + (UMAMI_WEBSITE_ID ? ' (con Umami)' : ' (sin Umami: EXPO_PUBLIC_UMAMI_WEBSITE_ID vacío)'),
  );
}

main();
