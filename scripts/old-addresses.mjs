// Las páginas que antes tenían el nombre en español: en cada una queda un aviso corto que lleva a la dirección de ahora (site/js/moved.js),
// para que los enlaces de correos y favoritos sigan sirviendo también en GitHub Pages. En Cloudflare las atiende PageController.js.
// Las escribe `npm run seo:build`.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { PAGES } from '../site/js/addresses.js';

const page = (to, up) => `<!doctype html>
<html lang="en" data-moved="${to}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>This page has moved | Solara Field School</title>
    <meta name="robots" content="noindex">
    <link rel="icon" href="${up}favicon.svg" type="image/svg+xml">
    <script type="module" src="${up}js/moved.js"></script>
</head>
<body><p>This page has moved: <a href="${up}${to}">open it here</a>.</p></body>
</html>
`;

/** `courses`: [dirección de antes, archivo de ahora] de cada página de curso en español. */
export async function writeOldAddresses(root, courses) {
    for (const [old, to] of [...Object.entries(PAGES).map(([from, now]) => [`${from}.html`, `${now}.html`]), ...courses]) {
        await mkdir(dirname(resolve(root, old)), { recursive: true });
        await writeFile(resolve(root, old), page(to, '../'.repeat(old.split('/').length - 1) || './'));
    }
}
