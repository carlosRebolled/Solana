// Correo del boletín: un mensaje del equipo o el aviso de un artículo nuevo. Vista pura: devuelve asunto, texto y HTML (todo texto se escapa).
// Siempre lleva cómo darse de baja. `site`: dirección del sitio, sin barra final.
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Las direcciones web se vuelven enlaces. Se parte antes de escapar para no enlazar un «&amp;» a medias.
const linked = (value) => value.split(/(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)])/).map((part, index) => (index % 2 ? `<a href="${esc(part)}" style="color:#005044">${esc(part)}</a>` : esc(part))).join('');
const paragraphs = (value) => value.split(/\n{2,}/).filter((block) => block.trim()).map((block) => `<p style="margin:0 0 14px">${linked(block).replaceAll('\n', '<br>')}</p>`).join('\n');

export const leaveLink = (site, subscriberId) => `${site}/blog?unsubscribe=${encodeURIComponent(subscriberId)}`;

export function newsletterMail(row, site) {
    const lang = row.language === 'es' ? 'es' : 'en';
    const say = (es, en) => (lang === 'es' ? es : en);
    const post = row.kind === 'post' && row.post_id;
    // En un mensaje del equipo, {nombre} o {name} es el nombre de pila de cada persona.
    const fill = (value) => (post ? value : value.replace(/\{(?:nombre|name)\}/gi, () => row.name.trim().split(/\s+/)[0]));
    const [title, body] = [fill(row[`subject_${lang}`]), fill(row[`body_${lang}`])];
    const subject = post ? say(`Nuevo en el blog: ${title}`, `New on the blog: ${title}`) : title;
    const hello = say(`Hola, ${row.name}:`, `Hi ${row.name},`);
    const link = post ? `${site}/article?post=${encodeURIComponent(row.post_id)}` : null;
    const button = say('Leer el artículo', 'Read the article');
    const leave = leaveLink(site, row.subscriber_id);
    const why = say('Recibes este correo porque te suscribiste al boletín de Solara Field School.', 'You’re getting this email because you subscribed to the Solara Field School newsletter.');
    const stop = say('Darme de baja', 'Unsubscribe');
    const text = [hello, '', ...(post ? [title, ''] : []), body, ...(link ? ['', `${button}: ${link}`] : []), '', '—', 'Solara Field School', '', why, `${stop}: ${leave}`].join('\n');
    const html = `<!doctype html><html lang="${lang}"><body style="margin:0;padding:24px;background:#f4efe6;font-family:Arial,sans-serif;color:#1f2a24">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px;line-height:1.5">
<p style="margin:0 0 16px">${esc(hello)}</p>
${post ? `<h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#005044">${esc(title)}</h1>` : ''}
${paragraphs(body)}
${link ? `<p style="margin:24px 0 0"><a href="${esc(link)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#005044;color:#ffffff;font-weight:bold;text-decoration:none">${button}</a></p>` : ''}
<p style="margin:28px 0 0;font-weight:bold;color:#005044">Solara Field School</p>
<p style="margin:16px 0 0;font-size:12px;color:#555">${why} <a href="${esc(leave)}" style="color:#005044">${stop}</a></p>
</div></body></html>`;
    return { subject, text, html, headers: { 'List-Unsubscribe': `<${leave}>` } };
}

// Confirmación al suscribirse. `row`: la persona suscrita.
const WELCOME = {
    subject_es: 'Ya estás en el boletín de Solara', subject_en: 'You’re on the Solara newsletter',
    body_es: 'Te avisaremos por correo cuando haya un artículo nuevo.\n\nPara dejar de recibirlo, usa el enlace «Darme de baja» de aquí abajo. Si tienes cuenta, también puedes hacerlo en el blog con la sesión abierta.',
    body_en: 'We’ll email you when there’s a new article.\n\nTo stop getting it, use the “Unsubscribe” link below. If you have an account, you can also do it on the blog while signed in.'
};
export const welcomeMail = (row, site) => newsletterMail({ ...row, ...WELCOME, kind: 'message', subscriber_id: row.id }, site);
