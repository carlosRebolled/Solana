// Correo saliente con Cloudflare Email Service (binding `send_email` llamado EMAIL en wrangler.jsonc).
// No usa claves: Cloudflare autoriza el envío porque el dominio de MAIL_FROM está activado en
// «Email Sending» de la cuenta. Ver server/README.md → «Correo saliente».

export const mailConfigured = (env) => Boolean(env.EMAIL && env.MAIL_FROM);

// Devuelve true si Cloudflare aceptó el correo. Si falla, deja el motivo en los registros del
// Worker y devuelve false: quien llama decide qué hacer (nunca se muestra a la persona).
export async function sendMail(env, { to, subject, text, html }) {
    try {
        await env.EMAIL.send({
            from: { email: env.MAIL_FROM, name: 'Solara Field School' },
            to,
            subject,
            text,
            html
        });
        return true;
    } catch (error) {
        console.error(`[correo] No se pudo enviar «${subject}»: ${error.code ?? error.name} ${error.message}`);
        return false;
    }
}
