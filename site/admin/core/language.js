// Idioma del panel. El principal es el inglés; el español es opcional y se elige con «English | Español» en el menú o en la
// página de acceso, igual para administración y colaboradores. Se recuerda en este navegador con el mismo ajuste del sitio.
//
//   tr('Guardar', 'Save')    lo que toca según el idioma. Primero el español, como en el resto del sitio. Sirve para textos y
//                            también para listas: plural(total, ...tr(['curso', 'cursos'], ['course', 'courses'])).
//   inLang(course)           su título en el idioma del panel y, si no lo tiene, en el otro (title_es y title_en).
//   named(row, 'course_title')  lo mismo para lo que llega como course_title y course_title_en.
//
// Cambiar de idioma vuelve a cargar la página (changeLanguage en app.js): así cambian también los textos que se arman una sola
// vez, como los estados o las columnas.
const KEY = 'solara-language';

function chosen() {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY));
        return Array.isArray(saved) && saved.length && !saved.includes('en') ? 'es' : 'en';
    } catch { return 'en'; /* sin almacenamiento, o con datos dañados */ }
}

let current = chosen();
if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = current;

export const lang = () => current;
export const tr = (es, en) => (current === 'en' ? en : es);
// Las parejas [español, inglés] que ya usa el sitio (environment.js, account-fields.js, theme.js…).
export const pick = (pair) => tr(pair[0], pair[1]);
// Para fechas, números y orden alfabético.
export const locale = () => tr('es', 'en-US');

// Dato que se guarda en los dos idiomas (title_es y title_en): el del panel o, si está vacío, el otro.
export const inLang = (row, field = 'title') => row?.[`${field}_${current}`] || row?.[`${field}_${tr('en', 'es')}`] || '';
// Nombre que el servidor manda en español con su versión en inglés al lado (course_title y course_title_en).
export const named = (row, field = 'title') => tr(row?.[field], row?.[`${field}_en`] || row?.[field]) ?? '';

export function saveLanguage(value) { localStorage.setItem(KEY, JSON.stringify([value])); }

// Solo para las pruebas, antes de cargar las vistas (tests/admin/es.mjs).
export const useLanguage = (value) => { current = value; };
