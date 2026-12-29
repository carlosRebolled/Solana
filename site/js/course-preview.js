// Vista previa de un curso que todavía no se publica: «course.html?course=<id>&preview=1». La ve solo el equipo (el servidor revisa el
// permiso) y no se puede comprar nada. En la demostración, el panel deja aquí el curso al abrirla (DEMO_PREVIEW).
import { api, backend } from './backend.js';

export const DEMO_PREVIEW = 'solara-demo-preview';
export const previewing = typeof location !== 'undefined' && /\/course(\.html)?$/.test(location.pathname) && new URLSearchParams(location.search).get('preview') === '1';
// 'ok', 'denied' (no entró con una cuenta del equipo), 'missing' o 'failed'.
export const preview = { result: null };

// Pone el curso junto a los del catálogo de esta página; en ninguna otra existe.
export async function loadPreview({ courses, englishCourses }) {
    const id = new URLSearchParams(location.search).get('course') ?? '';
    try {
        let found;
        if (backend) found = await api('GET', `/api/admin/courses/${encodeURIComponent(id)}/preview`, undefined, { timeout: 15_000 });
        else { try { found = JSON.parse(localStorage.getItem(DEMO_PREVIEW)); } catch { found = null; } }
        if (found?.course?.id !== id) { preview.result = 'missing'; return; }
        const at = courses.findIndex((course) => course.id === id);
        courses.splice(at === -1 ? courses.length : at, at === -1 ? 0 : 1, found.course);
        englishCourses[id] = found.english;
        preview.result = 'ok';
    } catch (error) {
        preview.result = error.status === 401 || error.status === 403 ? 'denied' : error.status === 404 ? 'missing' : 'failed';
    }
}
