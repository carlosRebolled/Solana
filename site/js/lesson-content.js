// Lo que comparten el aula del campus (campus.js) y la página de la clase (player.js): cuándo abren las clases
// de un curso, por qué no carga un video y cuánto pesa un archivo.
import { saleState, backend, account } from './data.js';
import { t, tr, lang, esc } from './ui.js';
import { launchText } from './course-sale.js';

// Un Early Bird antes de su día, o un curso que volvió a Próximamente, no entrega sus clases aunque ya sea de la
// persona. El equipo sí las ve, igual que en el servidor (server/src/policies/LessonPolicy.js).
const isTeam = () => backend && ['admin', 'editor'].includes(account.user?.role);
export const lessonsClosed = (course) => saleState(course) !== 'available' && !isTeam();

// «30 de enero de 2027», o '' si el curso no tiene fecha.
export const openingDate = (course) => launchText(course.launchDate, lang());

// Lo que va en lugar del botón. Solo un Early Bird promete el día: en Próximamente la fecha es estimada.
export function openingText(course) {
    const date = openingDate(course);
    return saleState(course) === 'presale' && date ? tr(`Abre el ${date}`, `Opens on ${date}`) : tr('Próximamente', 'Coming soon');
}
export function closedText(course) {
    const date = openingDate(course);
    if (saleState(course) === 'presale' && date) return tr('Ya lo tienes en tu cuenta. Ese día se abren sus clases y podrás verlas aquí.', 'It is already in your account. Its lessons open that day and you will be able to watch them here.');
    return `${tr('Las clases de este curso todavía no están abiertas. Tu matrícula se conserva.', 'The lessons of this course are not open yet. You are still enrolled.')}${date ? ` ${tr(`Fecha estimada: ${date}.`, `Estimated date: ${date}.`)}` : ''}`;
}

// Nombre de un curso de la cuenta que el equipo retiró por un tiempo (ya no viene en el catálogo), o ''.
export function retiredCourse(id) {
    const title = account.unavailable?.find((course) => course.id === id)?.title;
    return title ? t(title) || title[0] : '';
}

// Enlace para volver a entrar cuando la sesión venció y regresar a esta misma página.
export function signInLink() {
    const page = location.pathname.split('/').pop().replace(/\.html$/, '');
    return `<a href="./login.html?volver=${encodeURIComponent(`./${page}.html${location.search}${location.hash}`)}">${tr('Volver a entrar', 'Sign in again')}</a>`;
}

// Por qué no cargó un video. El evento `error` no trae el motivo, así que se pide un solo byte de la misma
// dirección y se lee lo que responde el servidor. `retry`: vale la pena volver a intentarlo ahora.
export async function videoProblem(course, src) {
    let status = 0;
    let code = '';
    try {
        const response = await fetch(src, { credentials: 'same-origin', headers: { Range: 'bytes=0-0' } });
        status = response.status;
        if (response.ok) response.body?.cancel();
        else code = (await response.json().catch(() => null))?.error?.code ?? '';
    } catch { /* sin conexión: status sigue en 0 */ }
    if (!status) return { html: tr('No hay conexión. Revisa tu internet y vuelve a intentarlo.', 'You are offline. Check your connection and try again.'), retry: true };
    if (status === 401) return { html: `${tr('Tu sesión venció.', 'Your session expired.')} ${signInLink()}`, retry: false };
    if (code === 'not_published') {
        const date = openingDate(course);
        return { html: esc(date ? tr(`Las clases de este curso abren el ${date}.`, `The lessons of this course open on ${date}.`) : tr('Esta clase todavía no está abierta.', 'This lesson is not open yet.')), retry: false };
    }
    if (status === 403) return { html: tr('Tu cuenta no tiene acceso a esta clase. Si crees que es un error, escríbenos.', 'Your account does not have access to this lesson. If you think this is a mistake, write to us.'), retry: false };
    if (code === 'no_video') return { html: tr('Esta clase todavía no tiene video. Mientras tanto puedes leer su guía y escribir en tu libreta.', 'This lesson does not have a video yet. Meanwhile you can read its guide and write in your notebook.'), retry: false };
    return { html: tr('No se pudo cargar el video. Revisa tu conexión y vuelve a intentarlo.', 'The video could not be loaded. Check your connection and try again.'), retry: true };
}

export const fileSize = (bytes) => (bytes >= 1024 ** 2 ? `${(bytes / 1024 ** 2).toFixed(1).replace('.', tr(',', '.'))} MB` : `${Math.max(1, Math.ceil(bytes / 1024))} KB`);
