// Estado comercial de un curso en el navegador (panel y demostración). Es la misma regla que usa el
// servidor en server/src/lib/courseSale.js; con servidor, lo que vale para cobrar y dar acceso es la
// del servidor.
//
//   soon       Próximamente: sin precio publicado, solo «Avísame».
//   presale    Early Bird: precio anticipado hasta el día del lanzamiento; las clases se abren ese día.
//   available  Disponible. El día del lanzamiento de un Early Bird todavía vale el precio anticipado.
//   hidden     Borrador o archivado.
//
// `course` usa precios en dólares: { status, price, early_price, launch_date }.

import { schoolDay as schoolToday } from './school-time.js';

// Las fechas son días de Costa Rica (UTC−6, sin horario de verano).
export { schoolToday };

export function saleOf(course, now = new Date()) {
    const today = schoolToday(now);
    const regular = course.price ?? null;
    const early = course.early_price ?? null;
    const launch = course.launch_date ?? null;
    if (course.status === 'published') return { state: 'available', price: regular, regular, launch: null };
    if (course.status !== 'coming_soon') return { state: 'hidden', price: null, regular, launch: null };
    if (early === null || !launch || regular === null) return { state: 'soon', price: null, regular: null, launch };
    if (today < launch) return { state: 'presale', price: early, regular, launch };
    return { state: 'available', price: today === launch ? early : regular, regular, launch };
}

// La misma fecha, corta, para casillas y matasellos: { day: '30', month: 'ene', year: '2027', text: '30 ene 2027' }.
export function shortDate(value, language = 'es') {
    const english = language === 'en';
    const date = new Date(`${value}T00:00:00Z`);
    const [day, year] = [String(date.getUTCDate()), String(date.getUTCFullYear())];
    const month = new Intl.DateTimeFormat(english ? 'en-US' : 'es-CR', { month: 'short', timeZone: 'UTC' }).format(date).replace('.', '');
    return { day, month, year, text: english ? `${month} ${day}, ${year}` : `${day} ${month} ${year}` };
}

// Fecha «2027-01-30» → «30 de enero de 2027» (o «January 30, 2027»).
export function launchText(value, language = 'es') {
    if (!value) return '';
    return new Intl.DateTimeFormat(language === 'en' ? 'en-US' : 'es-CR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
}
