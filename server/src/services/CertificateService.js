// Certificados de finalización: se emiten en el servidor al completar todas las clases de un curso
// con acceso, con un folio que cualquiera puede verificar en /certificado.html.
import { Certificate, newFolio } from '../models/Certificate.js';
import { lessonsOpen } from '../lib/courseSale.js';

// Emite los certificados que falten (puede no haber ninguno). Un Early Bird que todavía no abre no cuenta: sus clases
// no se pudieron ver. Devuelve los nuevos.
export async function issueCertificates(env, user) {
    const pending = (await Certificate.pendingFor(env.DB, user.id)).filter((course) => lessonsOpen(course));
    if (!pending.length) return [];
    const issuedAt = new Date().toISOString();
    const rows = pending.map((course) => ({
        id: newFolio(), userId: user.id, courseId: course.id, holderName: user.full_name,
        titleEs: course.title_es, titleEn: course.title_en, lessons: course.total, issuedAt
    }));
    await env.DB.batch(rows.map((row) => Certificate.createStatement(env.DB, row)));
    return rows;
}

// Certificados de la persona (emite antes los que falten, por ejemplo de cursos terminados antes de
// que existieran los folios).
export async function certificatesFor(env, user) {
    await issueCertificates(env, user);
    return (await Certificate.forUser(env.DB, user.id)).map(Certificate.toPublic);
}
