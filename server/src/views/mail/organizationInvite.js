// Correo con la invitación al equipo de una organización.
// Vista pura: recibe los datos y devuelve asunto, texto y HTML (todo texto se escapa).

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TEXTS = {
    es: {
        subject: (name) => `${name} te invitó a su equipo en Solara Field School`,
        intro: { staff: (name) => `${name} te invitó a unirte a su equipo en Solara Field School, donde su personal toma cursos en línea.`, director: (name) => `Te invitaron a dirigir el equipo de ${name} en Solara Field School: podrás invitar a tu personal y ver quién ya entró.` },
        how: 'Abre este enlace y crea tu cuenta, o entra con la que ya tienes:',
        button: 'Unirme al equipo',
        expires: (days) => `El enlace sirve una sola vez y vence en ${days} días.`,
        ignore: 'Si no esperabas esta invitación, ignora este correo: no se crea ninguna cuenta.',
        help: '¿Necesitas ayuda? Escribe a support@solarafieldschool.com.'
    },
    en: {
        subject: (name) => `${name} invited you to their team at Solara Field School`,
        intro: { staff: (name) => `${name} invited you to join their team at Solara Field School, where their staff takes online courses.`, director: (name) => `You were invited to manage the ${name} team at Solara Field School: you can invite your staff and see who has joined.` },
        how: 'Open this link and create your account, or sign in with the one you have:',
        button: 'Join the team',
        expires: (days) => `The link works only once and expires in ${days} days.`,
        ignore: 'If you weren’t expecting this invitation, ignore this email: no account is created.',
        help: 'Need help? Email support@solarafieldschool.com.'
    }
};

export function organizationInviteMail({ organization, role, link, days, language }) {
    const t = TEXTS[language] ?? TEXTS.en;
    const intro = t.intro[role](organization);
    const text = [intro, '', t.how, link, '', t.expires(days), t.ignore, '', t.help].join('\n');
    const html = `<!doctype html><html lang="${language === 'es' ? 'es' : 'en'}"><body style="margin:0;padding:24px;background:#f4efe6;font-family:Arial,sans-serif;color:#1f2a24">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
<p style="margin:0 0 16px;font-size:18px;font-weight:bold;color:#005044">Solara Field School</p>
<p>${esc(intro)}</p>
<p>${esc(t.how)}</p>
<p style="margin:24px 0"><a href="${esc(link)}" style="display:inline-block;background:#005044;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">${esc(t.button)}</a></p>
<p style="font-size:13px;color:#555;word-break:break-all">${esc(link)}</p>
<p style="font-size:13px;color:#555">${esc(t.expires(days))}<br>${esc(t.ignore)}</p>
<p style="font-size:13px;color:#555">${esc(t.help)}</p>
</div></body></html>`;
    return { subject: t.subject(organization).replace(/\s+/g, ' '), text, html };
}
