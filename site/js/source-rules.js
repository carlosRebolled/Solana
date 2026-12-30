// Biblioteca de fuentes y archivo de Google Search Console: reglas que comparten el servidor, el panel y su demostración.
// Cada opción: [clave, español, inglés].
export const ORIGINS = [['primary', 'Investigación original', 'Original research'], ['secondary', 'Resume o cita otros estudios', 'Summarizes or cites other studies'], ['institutional', 'Institución u organismo', 'Institution or agency']];
// Los seis criterios que debe cumplir una fuente.
export const CRITERIA = [
    ['author', 'Se sabe qué persona o institución la escribió', 'The person or institution that wrote it is known'],
    ['date', 'Tiene fecha y sigue vigente', 'It is dated and still current'],
    ['references', 'Sus referencias se pueden comprobar', 'Its references can be checked'],
    ['method', 'Explica su método, o no le corresponde', 'It explains its method, or doesn’t need one'],
    ['relevant', 'Trata justo de lo que escribimos', 'It is directly about what we write'],
    ['traceable', 'Cada dato que usamos se encuentra en ella', 'Every fact we use can be found in it']
];
const KEYS = CRITERIA.map(([key]) => key);

export const checksOf = (source) => String(source?.checks ?? '').split(',').filter((key) => KEYS.includes(key));
export const missingChecks = (source) => CRITERIA.filter(([key]) => !checksOf(source).includes(key));
/** Solo se cita la que cumple los seis. */
export const isReady = (source) => missingChecks(source).length === 0;

/** Los criterios marcados en el formulario («check_author»: true…) como se guardan. */
export const checksInput = (body) => KEYS.filter((key) => body[`check_${key}`] === true).join(',');

/** Como se escribe en el artículo: «Autor (año). Título. https://…», una por línea. */
export const citation = ({ author, year, title, url }) => [`${[author, year ? `(${year})` : ''].filter(Boolean).join(' ')}${author || year ? '. ' : ''}${title.replace(/\.$/, '')}.`, url].filter(Boolean).join(' ');

const lines = (text) => String(text ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
/** El artículo cita esta fuente: por su dirección o, si no tiene, por su título. */
export const cites = (post, source) => lines(post.sources).some((line) => (source.url ? line.split(/\s+/).includes(source.url) : line.toLowerCase().includes(source.title.toLowerCase())));
/** Agrega la fuente al texto de «Fuentes» del artículo, una sola vez. */
export const addCitation = (text, source) => (cites({ sources: text }, source) ? text : [...lines(text), citation(source)].join('\n'));

// ---------- Google Search Console ----------

// Una fila de un CSV, con comillas y comas adentro.
function cells(line) {
    const found = [];
    let cell = '';
    let quoted = false;
    for (let at = 0; at < line.length; at += 1) {
        const char = line[at];
        if (quoted && char === '"' && line[at + 1] === '"') { cell += '"'; at += 1; } else if (char === '"') quoted = !quoted;
        else if (char === ',' && !quoted) { found.push(cell); cell = ''; } else cell += char;
    }
    return [...found, cell].map((value) => value.trim());
}
const whole = (value) => Number(String(value).replace(/[^\d]/g, '')) || 0;
const decimal = (value) => Number(String(value).replace(',', '.').replace(/[^\d.]/g, '')) || null;

/** El artículo de una dirección del sitio: «…/article?post=<id>» o «…/articulo.html?post=<id>». Null si es otra página. */
export function postOfUrl(address) {
    try {
        const url = new URL(address);
        return /\/(article|articulo)(\.html)?$/.test(url.pathname) ? url.searchParams.get('post') : null;
    } catch { return null; }
}

/** Lee «Páginas.csv» de Search Console: [{ post_id, clicks, impressions, position }]. Suma las direcciones del mismo artículo. Null: no es ese archivo. */
export function readPerformance(text) {
    const [first, ...rest] = String(text ?? '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim());
    if (!first) return null;
    const names = cells(first).map((name) => name.toLowerCase());
    const column = (...words) => names.findIndex((name) => words.some((word) => name.startsWith(word)));
    const [clicks, impressions, position] = [column('cli'), column('impres'), column('posi')];
    if ([clicks, impressions, position].includes(-1)) return null;
    const total = new Map();
    for (const line of rest) {
        const row = cells(line);
        const id = postOfUrl(row[0]);
        if (!id) continue;
        const item = total.get(id) ?? { post_id: id, clicks: 0, impressions: 0, weight: 0 };
        const seen = whole(row[impressions]);
        item.clicks += whole(row[clicks]);
        item.impressions += seen;
        item.weight += seen * (decimal(row[position]) ?? 0);
        total.set(id, item);
    }
    return [...total.values()].map(({ weight, ...item }) => ({ ...item, position: item.impressions ? Math.round((weight / item.impressions) * 10) / 10 : null }));
}

/** Clics de cada 100 veces que salió en Google. */
export const ctr = ({ clicks, impressions }) => (impressions ? Math.round((1000 * clicks) / impressions) / 10 : 0);

/** Qué conviene revisar, con lo que dice Google: 'title' (se ve mucho y casi nadie entra), 'close' (a punto de llegar a la primera página) o ''. */
export function advice(row) {
    if (!row.impressions) return '';
    if (row.position > 10 && row.position <= 20) return 'close';
    return row.position <= 10 && row.impressions >= 100 && ctr(row) < 1 ? 'title' : '';
}
