// Certificados de finalización: se emiten en el servidor al completar todas las clases de un curso y aprobar sus exámenes,
// con acceso, con un folio que cualquiera puede verificar en /certificate.html.
import { Certificate, newFolio } from '../models/Certificate.js';
import { PathRecord } from '../models/PathRecord.js';
import { lessonsOpen } from '../lib/courseSale.js';
import { notFound } from '../lib/http.js';
import { notice } from './NotificationService.js';
import * as say from '../views/notifications.js';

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
    await env.DB.batch(rows.flatMap((row) => [
        Certificate.createStatement(env.DB, row),
        ...notice(env, { key: `certificate:${row.id}`, user: user.id, course: row.courseId, at: issuedAt, ...say.certificate(row) }, ['certificate', row.id, null])
    ]));
    return rows;
}

// Una constancia de ruta se anula igual, con su folio.
async function setRecordRevoked(env, folio, revoked) {
    const row = await PathRecord.find(env.DB, folio);
    if (!row) throw notFound('Certificado no encontrado.');
    if (Boolean(row.revoked_at) !== revoked) await PathRecord.setRevokedStatement(env.DB, folio, revoked ? new Date().toISOString() : null).run();
}

// Anularlo o volver a darlo por válido. Repetir lo mismo no cambia la fecha ni avisa otra vez.
export async function setCertificateRevoked(env, folio, revoked) {
    const row = await Certificate.find(env.DB, folio);
    if (!row) return setRecordRevoked(env, folio, revoked);
    if (Boolean(row.revoked_at) === revoked) return;
    const at = revoked ? new Date().toISOString() : null;
    await env.DB.batch([
        Certificate.setRevokedStatement(env.DB, folio, at),
        ...notice(env, {
            key: revoked ? `certificate_revoked:${folio}:${at}` : `certificate_restored:${folio}:${row.revoked_at}`,
            user: row.user_id, course: row.course_id, ...(revoked ? say.certificateRevoked(row) : say.certificateRestored(row))
        }, ['certificate', folio, at])
    ]);
}

// Certificados de la persona (emite antes los que falten, por ejemplo de cursos terminados antes de
// que existieran los folios).
export async function certificatesFor(env, user) {
    await issueCertificates(env, user);
    return (await Certificate.forUser(env.DB, user.id)).map(Certificate.toPublic);
}
