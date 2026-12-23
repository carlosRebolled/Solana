// Reconoce un MP4 por sus primeros bytes, no por su nombre. Lo usan el panel, antes de subirlo, y el servidor, antes de guardarlo.
// El archivo es una fila de cajas: 4 bytes con su tamaño y 4 con su tipo. La primera casi siempre es «ftyp»; algunos programas
// viejos empiezan por otra.
const FIRST_BOXES = ['ftyp', 'moov', 'mdat', 'free', 'skip', 'wide'];
// Las fotos HEIC y AVIF y los audios M4A empiezan igual: los distinguen los 4 bytes siguientes.
const NOT_VIDEO = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1', 'avif', 'avis', 'M4A ', 'M4B ', 'M4P '];
export function looksLikeMp4(head) {
    const word = (from) => String.fromCharCode(...head.slice(from, from + 4));
    return FIRST_BOXES.includes(word(4)) && !(word(4) === 'ftyp' && NOT_VIDEO.includes(word(8)));
}
