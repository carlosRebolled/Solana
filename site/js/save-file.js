// Guardar en la computadora o compartir desde el teléfono un archivo hecho en el navegador (PDF, imagen o texto).
// No se envía nada a ningún servidor.
export function saveFile(blob, name) {
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

// Abre el menú de compartir del teléfono (WhatsApp, Instagram…) si el navegador lo permite; si no, lo descarga.
// Devuelve 'shared', 'downloaded' o 'cancelled'.
export async function shareFile(blob, name, { text = '' } = {}) {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) {
        try {
            await navigator.share({ files: [file], text });
            return 'shared';
        } catch (error) {
            if (error?.name === 'AbortError') return 'cancelled';
        }
    }
    saveFile(blob, name);
    return 'downloaded';
}

/** Descarga lo que el servidor ya entrega como archivo adjunto, sin salir de la página. */
export function saveLink(href, name) {
    const link = Object.assign(document.createElement('a'), { href, download: name });
    document.body.append(link);
    link.click();
    link.remove();
}
