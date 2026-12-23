// Estado comercial de un curso y precio que se cobra hoy. Es la única regla de venta: la usan el
// catálogo, el pago y el acceso a las clases. (La versión de demostración del sitio repite la misma
// regla en site/js/data.js → saleOf.)
//
//   soon       Próximamente: sin precio publicado, solo «Avísame».
//   presale    Early Bird: precio anticipado hasta el día del lanzamiento; las clases se abren ese día.
//   available  Disponible: se compra y se ve de inmediato. El día del lanzamiento de un Early Bird
//              todavía vale el precio anticipado; desde el día siguiente, el regular.
//   hidden     Borrador o archivado: no se vende.

// Las fechas son días de Costa Rica (UTC−6, sin horario de verano).
const SCHOOL_OFFSET_MS = -6 * 60 * 60 * 1000;
export const schoolToday = (now = new Date()) => new Date(now.getTime() + SCHOOL_OFFSET_MS).toISOString().slice(0, 10);

// Las clases se pueden ver hoy: el curso está disponible, o archivado para quien ya lo tiene. En un Early Bird, no
// hasta el día del lanzamiento. La usan los certificados, los créditos y las opiniones.
export const lessonsOpen = (course, now = new Date()) => course.status === 'archived' || saleOf(course, now).state === 'available';

export function saleOf(course, now = new Date()) {
    const today = schoolToday(now);
    const regular = course.price_cents ?? null;
    const early = course.early_price_cents ?? null;
    const launch = course.launch_date ?? null;
    if (course.status === 'published') return { state: 'available', price_cents: regular, regular_cents: regular, launch_date: null };
    if (course.status !== 'coming_soon') return { state: 'hidden', price_cents: null, regular_cents: regular, launch_date: null };
    if (early === null || !launch || regular === null) return { state: 'soon', price_cents: null, regular_cents: null, launch_date: launch };
    if (today < launch) return { state: 'presale', price_cents: early, regular_cents: regular, launch_date: launch };
    return { state: 'available', price_cents: today === launch ? early : regular, regular_cents: regular, launch_date: launch };
}
