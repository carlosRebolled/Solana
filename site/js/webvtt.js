// Subtítulos: lee un archivo .vtt o .srt y lo deja en WebVTT limpio. Lo usan el servidor (para revisar lo que llega), el panel
// (para avisar antes de enviar), el campus y la demostración: así los cuatro leen lo mismo.
export const CAPTION_LIMITS = { size: 200 * 1024, lines: 2000, text: 500 };
export const TOO_BIG = 'Los subtítulos pesan demasiado: el máximo es 200 KB.';

const TIME = String.raw`(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})`;
const TIMES = new RegExp(String.raw`^\s*${TIME}\s*-->\s*${TIME}(?:\s.*)?$`);
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&nbsp;': ' ', '&lrm;': '', '&rlm;': '' };

const seconds = ([hours = 0, minutes, whole, fraction]) => (minutes > 59 || whole > 59 ? NaN : Number(hours) * 3600 + Number(minutes) * 60 + Number(whole) + Number(fraction.padEnd(3, '0')) / 1000);
// Sin etiquetas: el estilo lo pone el campus. De «<v Ana>» queda el nombre de quien habla.
const plain = (line) => line.replace(/<v(?:\.[^\s>]*)?\s+([^>]+)>/gi, '$1: ').replace(/<\/?[a-z0-9][^>]*>|\{\\[^}]*\}/gi, '')
    .replace(/&(?:amp|lt|gt|nbsp|lrm|rlm);/g, (entity) => ENTITIES[entity]).replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim();

// { cues: [{ start, end, text }] } con los tiempos en segundos, o { problem } con el motivo en español, listo para mostrar
// (su traducción está en server-messages.js).
export function parseCaptions(source) {
    const text = String(source ?? '').replace(/^\uFEFF/, '');
    if (text.length > CAPTION_LIMITS.size) return { problem: TOO_BIG };
    const lines = text.split(/\r\n|\r|\n/);
    const cues = [];
    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index];
        // Los apuntes y los estilos de un .vtt no se muestran.
        if (/^(NOTE|STYLE|REGION)(\s|$)/.test(line)) { while (lines[index + 1]?.trim()) index += 1; continue; }
        if (!line.includes('-->')) continue;
        const number = index + 1;
        const found = line.match(TIMES);
        const [start, end] = found ? [seconds(found.slice(1, 5)), seconds(found.slice(5, 9))] : [NaN, NaN];
        if (!Number.isFinite(start) || !Number.isFinite(end)) return { problem: `Revisa el tiempo de la línea ${number}: va como 00:01:05.000 --> 00:01:08.000.` };
        if (end <= start) return { problem: `En la línea ${number}, el subtítulo termina antes de empezar.` };
        if (cues.length && start < cues.at(-1).start) return { problem: `La línea ${number} empieza antes que el subtítulo anterior. Deben ir en orden.` };
        const said = [];
        while (lines[index + 1]?.trim() && !lines[index + 1].includes('-->')) said.push(plain(lines[index += 1]));
        // Sin una línea vacía en medio, el número del siguiente quedó pegado al texto.
        if (lines[index + 1]?.includes('-->') && /^\d+$/.test(said.at(-1) ?? '')) said.pop();
        const value = said.filter(Boolean).join('\n');
        if (value.length > CAPTION_LIMITS.text) return { problem: `El subtítulo de la línea ${number} es muy largo: hasta 500 letras.` };
        if (value) cues.push({ start, end, text: value });
        if (cues.length > CAPTION_LIMITS.lines) return { problem: 'Hay demasiados subtítulos: el máximo por clase es 2000.' };
    }
    return cues.length ? { cues } : { problem: 'No encontramos subtítulos con su tiempo. Usa un archivo .vtt o .srt, o pega su contenido completo.' };
}

const pad = (value, size = 2) => String(value).padStart(size, '0');
function stamp(value) {
    const total = Math.round(value * 1000);
    return `${pad(Math.floor(total / 3600e3))}:${pad(Math.floor(total / 60e3) % 60)}:${pad(Math.floor(total / 1000) % 60)}.${pad(total % 1000, 3)}`;
}
const safe = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const toVtt = (cues) => `WEBVTT\n\n${cues.map((cue) => `${stamp(cue.start)} --> ${stamp(cue.end)}\n${safe(cue.text)}\n`).join('\n')}`;
