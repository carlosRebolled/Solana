// Prepara una foto antes de subirla: una de cámara (8 o 12 MB, 4000 px) se reduce aquí mismo, para que el sitio cargue rápido
// y la subida no falle por peso. Avisa si es tan chica que se verá borrosa.
import { tr } from './language.js';

const MAX_WIDTH = 1920;
const MAX_HEIGHT = 2400;
const LIGHT = 1024 * 1024; // hasta 1 MB no hace falta tocarla
const GOOD_WIDTH = 1600;

// Medidas con las que se guarda: caben en 1920 × 2400 sin deformarse ni agrandarse.
export function fitWithin(width, height) {
    const scale = Math.min(1, MAX_WIDTH / width, MAX_HEIGHT / height);
    return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export const smallPhotoText = (width) => (width && width < GOOD_WIDTH ? tr(`Esta foto mide ${width} px de ancho: en grande se verá borrosa. Recomendado: 1920 px o más.`, `This photo is ${width} px wide, so it will look blurry at large sizes. We recommend 1920 px or more.`) : '');

// La foto abierta por el navegador, que ya la endereza según cómo se tomó. null si no la puede abrir.
async function open(file) {
    const url = URL.createObjectURL(file);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        return image;
    } catch { return null; } finally { URL.revokeObjectURL(url); }
}

// Ancho en píxeles, o null si no se puede abrir.
export const photoWidth = async (file) => (await open(file))?.naturalWidth ?? null;

// Devuelve el archivo listo para subir. Si ya cabe y pesa poco, o si el navegador no lo puede abrir, es el mismo: el servidor
// revisa el tipo y el tamaño de todas formas.
export async function preparePhoto(file) {
    const image = await open(file);
    if (!image) return file;
    const size = fitWithin(image.naturalWidth, image.naturalHeight);
    if (size.width === image.naturalWidth && file.size <= LIGHT) return file;
    const canvas = Object.assign(document.createElement('canvas'), size);
    const paint = canvas.getContext('2d');
    // Las portadas se guardan en JPG, que no tiene transparencia.
    paint.fillStyle = '#fff';
    paint.fillRect(0, 0, size.width, size.height);
    paint.imageSmoothingQuality = 'high';
    paint.drawImage(image, 0, 0, size.width, size.height);
    const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.85); });
    // Una que ya estaba bien comprimida no se cambia por otra más pesada.
    if (!blob || (blob.size >= file.size && size.width === image.naturalWidth)) return file;
    return new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' });
}
