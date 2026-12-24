// Correo «Elige tu contraseña» que se envía con «¿Olvidaste tu contraseña?».
// Vista pura: recibe los datos y devuelve asunto, texto y HTML (todo texto se escapa).

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TEXTS = {
    es: {
        subject: 'Elige una nueva contraseña para Solara Field School',
        hello: (name) => `Hola, ${name}:`,
        intro: 'Alguien pidió cambiar la contraseña de tu cuenta en Solara Field School. Para elegir una nueva, abre este enlace:',
        button: 'Elegir mi contraseña',
        expires: (hours) => `El enlace sirve una sola vez y vence en ${hours} ${hours === 1 ? 'hora' : 'horas'}.`,
        ignore: 'Si no fuiste tú, ignora este correo: tu contraseña no cambia.',
        help: '¿Necesitas ayuda? Escribe a support@solarafieldschool.com.'
    },
    en: {
        subject: 'Choose a new password for Solara Field School',
        hello: (name) => `Hi ${name},`,
        intro: 'Someone asked to change the password of your Solara Field School account. To choose a new one, open this link:',
        button: 'Choose my password',
        expires: (hours) => `The link works only once and expires in ${hours} ${hours === 1 ? 'hour' : 'hours'}.`,
        ignore: "If it wasn't you, ignore this email: your password stays the same.",
        help: 'Need help? Email support@solarafieldschool.com.'
    }
};

export function passwordResetMail({ name, link, hours, language }) {
    const t = TEXTS[language] ?? TEXTS.en;
    // Primer nombre con mayúscula inicial («carlos» → «Carlos»), aunque la cuenta lo tenga en minúscula.
    const word = String(name ?? '').trim().split(/\s+/)[0];
    const firstName = word ? word[0].toLocaleUpperCase() + word.slice(1) : (language === 'es' ? '' : 'there');
    const text = [t.hello(firstName), '', t.intro, link, '', t.expires(hours), t.ignore, '', t.help].join('\n');
    const html = `<!doctype html><html lang="${language === 'es' ? 'es' : 'en'}"><body style="margin:0;padding:24px;background:#f4efe6;font-family:Arial,sans-serif;color:#1f2a24">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
<p style="margin:0 0 16px;font-size:18px;font-weight:bold;color:#005044">Solara Field School</p>
<p>${esc(t.hello(firstName))}</p>
<p>${esc(t.intro)}</p>
<p style="margin:24px 0"><a href="${esc(link)}" style="display:inline-block;background:#005044;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">${esc(t.button)}</a></p>
<p style="font-size:13px;color:#555;word-break:break-all">${esc(link)}</p>
<p style="font-size:13px;color:#555">${esc(t.expires(hours))}<br>${esc(t.ignore)}</p>
<p style="font-size:13px;color:#555">${esc(t.help)}</p>
</div></body></html>`;
    return { subject: t.subject, text, html };
}
