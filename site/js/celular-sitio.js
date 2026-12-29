// Celular: lo común de la portada, el catálogo, los cursos, el pago, el inicio de sesión y las páginas para leer (css/celular-sitio.css).
import './phone-keyboard.js';

const $ = (id) => document.getElementById(id);

// La página llega hasta los bordes de la pantalla, como en el campus: solo así el iPhone dice cuánto mide su margen de abajo, y lo que
// está fijo ahí lo respeta. Con el teléfono acostado, no: el contenido quedaría detrás de la cámara.
const phone = matchMedia('screen and (max-width: 640px)');
const fitScreen = () => { document.querySelector('meta[name="viewport"]').content = `width=device-width, initial-scale=1${phone.matches ? ', viewport-fit=cover' : ''}`; };
fitScreen();
phone.addEventListener('change', fitScreen);

// Al bajar, el encabezado se queda en una sola fila.
const header = $('sales-header');
const mark = () => { header.dataset.scrolled = String(scrollY > 8); };
addEventListener('scroll', mark, { passive: true });

// Buscar, «Configuración» y la cuenta están también al final del menú y abren lo mismo que los de arriba.
$('navigation-toggle').addEventListener('click', () => { $('menu-account').textContent = document.querySelector('#account-link .account-label').textContent; });
$('menu-account').addEventListener('click', () => { location.href = $('account-link').href; });
$('menu-search').addEventListener('click', () => $('search-input')?.focus());
// Un momento después: el toque que cierra el menú también cerraría el panel (settings.js).
$('menu-settings').addEventListener('click', () => setTimeout(() => $('settings-toggle').click()));

// El idioma, que en la computadora va junto a «Configuración», en el celular está dentro del menú: arriba no cabe.
const languages = $('language-switch');
const placeLanguages = () => { if (phone.matches) $('menu-account').before(languages); else $('settings-toggle').after(languages); };
if (languages) { placeLanguages(); phone.addEventListener('change', () => { placeLanguages(); dispatchEvent(new Event('resize')); }); } // el encabezado se mide otra vez (settings.js)

// En el pago, los botones redondos («Ayuda» y «Subir») se apartan mientras tapan el total, las condiciones, un aviso, la tarjeta o un botón de pagar.
const under = new Set();
const watch = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) under[isIntersecting ? 'add' : 'delete'](target);
    document.body.toggleAttribute('data-clear', under.size > 0);
}, { rootMargin: '-86% 0px 0px 0px' }); // solo la franja de abajo, donde flotan
for (const node of document.querySelectorAll('.co-total, .co-terms, #checkout-message, #demo-approval, #pay-notice, #soon-message, .co-pay, .co-sheet, .co-other')) watch.observe(node);
