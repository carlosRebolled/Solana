// Correo que el equipo escribe desde el panel. Vista pura: devuelve texto y HTML (todo texto se escapa).
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const QUOTE = { es: 'Tu mensaje:', en: 'Your message:' };

// Las direcciones web se vuelven enlaces. Se parte antes de escapar para no enlazar un «&amp;» a medias.
const linked = (value) => value.split(/(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)])/).map((part, index) => (index % 2 ? `<a href="${esc(part)}" style="color:#005044">${esc(part)}</a>` : esc(part))).join('');
const paragraphs = (value) => value.split(/\n{2,}/).map((block) => `<p>${linked(block).replaceAll('\n', '<br>')}</p>`).join('\n');

// `quote`: el mensaje de la persona al que se responde (opcional).
export function staffMessageMail({ body, quote = '', language = 'en' }) {
    const lang = language === 'es' ? 'es' : 'en';
    const text = [body, '', '—', 'Solara Field School', ...(quote ? ['', QUOTE[lang], ...quote.split('\n').map((line) => `> ${line}`)] : [])].join('\n');
    const html = `<!doctype html><html lang="${lang}"><body style="margin:0;padding:24px;background:#f4efe6;font-family:Arial,sans-serif;color:#1f2a24">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px;line-height:1.5">
${paragraphs(body)}
<p style="margin:24px 0 0;font-weight:bold;color:#005044">Solara Field School</p>
${quote ? `<div style="margin-top:24px;padding-left:12px;border-left:3px solid #A8CBB9;font-size:13px;color:#555"><p style="margin:0 0 6px">${QUOTE[lang]}</p>${esc(quote).replaceAll('\n', '<br>')}</div>` : ''}
</div></body></html>`;
    return { text, html };
}
