// Correo automático con el mismo texto que un aviso del campus (compra, apertura de un curso, llamada confirmada y certificado).
// Vista pura: devuelve asunto, texto y HTML (todo texto se escapa). `site`: dirección del sitio, sin barra final.
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function noticeMail(row, site) {
    const lang = row.language === 'es' ? 'es' : 'en';
    const say = (es, en) => (lang === 'es' ? es : en);
    const title = row[`title_${lang}`];
    const body = row[`body_${lang}`];
    const hello = row.name ? say(`Hola, ${row.name}:`, `Hi ${row.name},`) : say('Hola:', 'Hi,');
    const link = row.link ? `${site}/${row.link.replace(/^\.\//, '')}` : null;
    const why = say('Te escribimos porque tienes una cuenta en Solara Field School. Este correo es sobre tu cuenta o tus cursos, no es publicidad.', 'You’re getting this email because you have a Solara Field School account. It’s about your account or courses, not advertising.');
    const button = say('Abrir en mi campus', 'Open in my campus');
    const text = [hello, '', title, '', body, ...(link ? ['', `${button}: ${link}`] : []), '', '—', 'Solara Field School', '', why].join('\n');
    const html = `<!doctype html><html lang="${lang}"><body style="margin:0;padding:24px;background:#f4efe6;font-family:Arial,sans-serif;color:#1f2a24">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px;line-height:1.5">
<p style="margin:0 0 16px">${esc(hello)}</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#005044">${esc(title)}</h1>
<p style="margin:0">${esc(body)}</p>
${link ? `<p style="margin:24px 0 0"><a href="${esc(link)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#005044;color:#ffffff;font-weight:bold;text-decoration:none">${button}</a></p>` : ''}
<p style="margin:28px 0 0;font-weight:bold;color:#005044">Solara Field School</p>
<p style="margin:16px 0 0;font-size:12px;color:#555">${why}</p>
</div></body></html>`;
    return { subject: title, text, html };
}
