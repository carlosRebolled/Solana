import './addresses.js'; // primero: deja en la barra la dirección nueva antes de que otra parte la lea

// Entorno en el que corre el sitio. Una sola base de código, tres comportamientos:
//
//   demo         GitHub Pages (o cualquier copia sin servidor). Cuenta de demostración, datos fijos
//                de data.js y todo guardado solo en el navegador. Nunca toca datos reales.
//   development  Tu computadora con `npm run server:dev`. Cuentas reales y base de datos local.
//   production   Cloudflare. Cuentas reales y base de datos de producción.
//
// El servidor anuncia su entorno con <meta name="solara-env" content="development|production">
// (server/src/controllers/PageController.js). Sin esa marca el sitio es demostración, así una página
// copiada a otro lugar nunca intenta usar cuentas reales.
const ENVIRONMENTS = {
    demo: {
        name: 'demo',
        backend: false,
        demoAccount: true,
        banner: {
            tone: 'demo',
            title: ['Versión de demostración', 'Demo version'],
            text: ['Las cuentas, los pagos y el progreso son de prueba y se guardan solo en este navegador. No se cobra nada.', 'Accounts, payments and progress are for testing and are saved only in this browser. Nothing is charged.']
        }
    },
    development: {
        name: 'development',
        backend: true,
        demoAccount: false,
        banner: {
            tone: 'dev',
            title: ['Entorno local', 'Local environment'],
            text: ['Cuentas reales con la base de datos de desarrollo de esta computadora.', 'Real accounts with this computer’s development database.']
        }
    },
    production: {
        name: 'production',
        backend: true,
        demoAccount: false,
        banner: null
    }
};

// El sitio y el campus abren en inglés y el español se elige con las banderas junto a «Configuración». Con false se quita esa opción y todo se ve solo en
// inglés (los textos siguen guardados en los dos idiomas). El panel del equipo no depende de esto. Con la opción apagada, el español se
// puede revisar en la consola del navegador: localStorage.setItem('solara-spanish', '1').
const OFFER_SPANISH = true;
export const offersSpanish = OFFER_SPANISH || (() => { try { return localStorage.getItem('solara-spanish') === '1'; } catch { return false; } })();

const declared = typeof document === 'undefined' ? null : document.querySelector('meta[name="solara-env"]')?.content;

export const environment = ENVIRONMENTS[declared] ?? ENVIRONMENTS.demo;
