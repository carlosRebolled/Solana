// Configuración por entorno. La misma base de código corre en dos lugares y aquí se decide qué
// está permitido en cada uno. El entorno sale de la variable APP_ENV:
//   development → tu computadora (server/.dev.vars pone APP_ENV=development)
//   production  → Cloudflare (valor de server/wrangler.jsonc; también si falta o es otra cosa)
// Ante cualquier duda se usa producción, que es lo más restrictivo.
//
// El tercer entorno, la demostración de GitHub Pages, no tiene servidor: lo detecta el sitio
// (site/js/environment.js) porque las páginas no traen la marca que agrega este servidor.

const ENVIRONMENTS = {
    development: {
        name: 'development',
        // Pagos simulados con «Simular pago aprobado»: solo si además DEMO_PAYMENTS = "true".
        allowsDemoPayments: true,
        // Las claves de prueba de PayPal (Sandbox) cobran dinero ficticio: sirven para probar aquí.
        allowsSandboxPayments: true,
        // En tu computadora el sitio se abre con http://.
        requiresHttps: false,
        // Sin servicio de correo: el enlace para elegir contraseña se muestra en la terminal.
        recoveryDelivery: 'console',
        // Los correos automáticos no salen, para no escribirle a nadie por una prueba. Para probarlos: AUTO_MAILS = "true" en .dev.vars.
        sendsAutoMails: false
    },
    production: {
        name: 'production',
        // Nunca: ni con DEMO_PAYMENTS = "true" se pueden desbloquear cursos sin pagar.
        allowsDemoPayments: false,
        // Tampoco con claves de prueba de PayPal: cualquiera podría «pagar» con dinero ficticio.
        allowsSandboxPayments: false,
        // Una dirección con http:// se abre en https (ver middleware/secureTransport.js).
        requiresHttps: true,
        // Por correo (Cloudflare Email Service). Solo si el binding EMAIL existe y MAIL_FROM tiene
        // un remitente del dominio activado; si no, la recuperación queda desactivada y el
        // administrador genera el enlace desde «Personas».
        recoveryDelivery: 'email',
        // Compra, apertura de un curso, llamada confirmada y certificado (NoticeMailService).
        sendsAutoMails: true
    }
};

import { mailConfigured } from '../lib/mail.js';

export function environmentOf(env) {
    const base = env.APP_ENV === 'development' ? ENVIRONMENTS.development : ENVIRONMENTS.production;
    return {
        name: base.name,
        development: base.name === 'development',
        production: base.name === 'production',
        requiresHttps: base.requiresHttps,
        demoPayments: base.allowsDemoPayments && env.DEMO_PAYMENTS === 'true',
        sandboxPayments: base.allowsSandboxPayments,
        // Que quien dirige pueda suscribirse solo. En producción sigue cerrado hasta poner ORGANIZATION_SUBSCRIPTIONS = "true".
        organizationSubscriptions: base.name === 'development' || env.ORGANIZATION_SUBSCRIPTIONS === 'true',
        // Cómo llega el enlace de «¿Olvidaste tu contraseña?»: 'console', 'email' o null (no disponible).
        passwordRecovery: base.recoveryDelivery === 'email' && !mailConfigured(env) ? null : base.recoveryDelivery,
        // Si además se envía el correo. En desarrollo, con MAIL_FROM en .dev.vars, `wrangler dev`
        // lo simula: no sale a internet, se muestra en la terminal y se guarda en un archivo.
        autoMails: mailConfigured(env) && (base.sendsAutoMails ? env.AUTO_MAILS !== 'false' : env.AUTO_MAILS === 'true'),
        recoveryMail: mailConfigured(env) && (base.recoveryDelivery === 'email' || base.name === 'development')
    };
}
