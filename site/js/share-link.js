// Compartir un enlace: en el teléfono abre su menú (WhatsApp, correo, lo que tenga); en computadora, o si no se puede, lo copia.
// Devuelve 'shared', 'copied', 'cancelled' o 'failed' (ni compartir ni copiar: hay que mostrar el enlace).
export async function shareLink(url, title) {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        try {
            await navigator.share({ title, url });
            return 'shared';
        } catch (error) {
            if (error?.name === 'AbortError') return 'cancelled';
        }
    }
    try {
        await navigator.clipboard.writeText(url);
        return 'copied';
    } catch {
        return 'failed';
    }
}

// Lo que se le dice a la persona después (nada si abrió el menú del teléfono o lo cerró).
export const shareNotice = (result, url, tr) => ({
    copied: tr('Enlace copiado.', 'Link copied.'),
    failed: tr(`Copia este enlace: ${url}`, `Copy this link: ${url}`)
}[result] ?? '');
