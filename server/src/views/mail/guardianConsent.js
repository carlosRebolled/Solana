// Correos a la madre, el padre o el tutor: el que pide el permiso y la copia de lo que firmó.
// Vista pura: recibe los datos y devuelve asunto, texto y HTML (todo texto se escapa).
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function letter({ language, subject, hello, body, button, link, extra = '', foot }) {
    const text = [hello, '', ...body, '', `${button}: ${link}`, ...(extra ? ['', extra] : []), '', ...foot].join('\n');
    const html = `<!doctype html><html lang="${language}"><body style="margin:0;padding:24px;background:#f4efe6;font-family:Arial,sans-serif;color:#1f2a24">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px;line-height:1.5">
<p style="margin:0 0 16px;font-size:18px;font-weight:bold;color:#005044">Solara Field School</p>
<p>${esc(hello)}</p>${body.map((line) => `<p>${esc(line)}</p>`).join('')}
<p style="margin:24px 0"><a href="${esc(link)}" style="display:inline-block;background:#005044;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">${esc(button)}</a></p>
<p style="font-size:13px;color:#555;word-break:break-all">${esc(link)}</p>
${extra ? `<div style="font-size:13px;border-top:1px solid #ddd;padding-top:12px">${esc(extra).replace(/\n/g, '<br>')}</div>` : ''}
<p style="font-size:13px;color:#555">${foot.map(esc).join('<br>')}</p>
</div></body></html>`;
    return { subject: subject.replace(/\s+/g, ' '), text, html };
}

export function consentRequestMail({ guardian, person, organization, link, days, language }) {
    const say = (es, en) => (language === 'es' ? es : en);
    return letter({
        language, link, subject: say(`${person} necesita tu permiso para tomar cursos en Solara Field School`, `${person} needs your permission to take courses at Solara Field School`),
        hello: say(`Hola, ${guardian}:`, `Hi ${guardian},`),
        body: [say(`${person} quiere tomar cursos en línea con el equipo de ${organization} y nos dio tu correo como su madre, padre o tutor.`, `${person} wants to take online courses with the ${organization} team and gave us your email address as their parent or legal guardian.`),
            say('Como todavía no tiene 18 años, su cuenta espera tu permiso. Abre el enlace para leerlo y decidir.', 'Because they are not 18 yet, their account is waiting for your permission. Open the link to read it and decide.')],
        button: say('Leer el permiso', 'Read the permission'),
        foot: [say(`El enlace vence en ${days} días. No lo compartas: sirve para firmar en tu nombre.`, `The link expires in ${days} days. Don’t share it: it lets someone sign in your name.`), say('Si no conoces a esta persona, ignora este correo o elige «No doy permiso» en el enlace.', 'If you don’t know this person, ignore this email or choose “I don’t give permission” at the link.'), say('¿Dudas? Escribe a support@solarafieldschool.com.', 'Questions? Email support@solarafieldschool.com.')]
    });
}

export function consentCopyMail({ guardian, person, organization, link, document, language }) {
    const say = (es, en) => (language === 'es' ? es : en);
    return letter({
        language, link, subject: say(`Copia del permiso que firmaste para ${person}`, `Copy of the permission you signed for ${person}`),
        hello: say(`Hola, ${guardian}:`, `Hi ${guardian},`),
        body: [say(`Recibimos tu permiso para que ${person} tome cursos con ${organization}. Solara lo revisa antes de activar la cuenta.`, `We received your permission for ${person} to take courses with ${organization}. Solara reviews it before activating the account.`),
            say('Guarda este correo: con el mismo enlace puedes ver el permiso o retirarlo cuando quieras.', 'Keep this email: you can use the same link to see the permission or withdraw it at any time.')],
        button: say('Ver o retirar el permiso', 'See or withdraw the permission'), extra: document,
        foot: [say('Si no firmaste este permiso, retíralo con el enlace y escríbenos a support@solarafieldschool.com.', 'If you didn’t sign this permission, withdraw it using the link and email us at support@solarafieldschool.com.')]
    });
}
