// Configuración por entorno. La misma base de código corre en dos lugares y aquí se decide qué
// está permitido en cada uno. El entorno sale de la variable APP_ENV:
//   development → tu computadora (server/.dev.vars pone APP_ENV=development)
//   production  → Cloudflare (valor de server/wrangler.jsonc; también si falta o es otra cosa)
// Ante cualquier duda se usa producción, que es lo más restrictivo.
//
// El tercer entorno, la demostración de GitHub Pages, no tiene servidor: lo detecta el sitio
// (site/environment.js) porque las páginas no traen la marca que agrega este servidor.

const ENVIRONMENTS = {
    development: {
        name: 'development',
        // Pagos simulados con «Simular pago aprobado»: solo si además DEMO_PAYMENTS = "true".
        allowsDemoPayments: true,
        // Sin servicio de correo: el enlace para elegir contraseña se muestra en la terminal.
        recoveryDelivery: 'console'
    },
    production: {
        name: 'production',
        // Nunca: ni con DEMO_PAYMENTS = "true" se pueden desbloquear cursos sin pagar.
        allowsDemoPayments: false,
        // Todavía sin servicio de correo: la persona escribe y el administrador le genera el enlace.
        // Cuando se elija un servicio, aquí va 'email' y su envío en services/AccountService.js.
        recoveryDelivery: null
    }
};

export function environmentOf(env) {
    const base = env.APP_ENV === 'development' ? ENVIRONMENTS.development : ENVIRONMENTS.production;
    return {
        name: base.name,
        development: base.name === 'development',
        production: base.name === 'production',
        demoPayments: base.allowsDemoPayments && env.DEMO_PAYMENTS === 'true',
        // Cómo llega el enlace de «¿Olvidaste tu contraseña?»: 'console' o null (no disponible).
        passwordRecovery: base.recoveryDelivery
    };
}
