// Certificados de finalización: folio, enlace de verificación y «Agregar a LinkedIn».
// Con servidor, los certificados (y su folio) los emite el servidor al completar un curso. En la
// demostración se muestran con un folio de ejemplo (SFS-DEMO-…) que no tiene validez.
import { backend, api } from './backend.js';
import { pauseSync } from './campus-sync.js';

export const ISSUER = 'Solara Field School';

// Página pública donde cualquiera revisa el folio (es el «enlace de la credencial» para LinkedIn).
export const verifyUrl = (folio) => new URL(`./certificado.html?folio=${encodeURIComponent(folio)}`, location.href).href;

// Misma forma que en el servidor: SFS-XXXX-XXXX, con o sin guiones ni espacios.
export function normalizeFolio(value) {
    const plain = String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return /^SFS[A-Z0-9]{8}$/.test(plain) ? `SFS-${plain.slice(3, 7)}-${plain.slice(7)}` : null;
}

// Folio de ejemplo de la demostración: SFS-DEMO-CAMP para el curso «campo».
export const demoFolio = (courseId) => `SFS-DEMO-${(String(courseId).toUpperCase().replace(/[^A-Z0-9]/g, '') + 'XXXX').slice(0, 4)}`;
export const isDemoFolio = (folio) => String(folio).startsWith('SFS-DEMO-');

// «Agregar a mi perfil» de LinkedIn con el curso, Solara como institución emisora, la fecha de
// emisión (la misma que se ve en el certificado, en hora local), el folio y el enlace de verificación ya
// llenos. LinkedIn no admite una descripción por este medio: la persona la escribe allí si quiere.
export function linkedinUrl({ title, folio, issuedAt }) {
    const date = new Date(issuedAt);
    const params = new URLSearchParams({
        startTask: 'CERTIFICATION_NAME',
        name: title,
        organizationName: ISSUER,
        issueYear: String(date.getFullYear()),
        issueMonth: String(date.getMonth() + 1),
        certUrl: verifyUrl(folio),
        certId: folio
    });
    return `https://www.linkedin.com/profile/add?${params}`;
}

// Certificados de la cuenta por curso (solo con servidor). null si no se pudieron cargar; si es porque venció la sesión,
// el campus lo avisa con el enlace para volver a entrar.
export async function loadCertificates() {
    if (!backend) return null;
    try {
        const { certificates } = await api('GET', '/api/me/certificates');
        return new Map(certificates.map((certificate) => [certificate.course, certificate]));
    } catch (error) {
        if (error.status === 401) pauseSync();
        return null;
    }
}

// Verificación pública de un folio. Devuelve el certificado, o null si no existe.
export async function verifyCertificate(folio) {
    try {
        return (await api('GET', `/api/certificates/${encodeURIComponent(folio)}`)).certificate;
    } catch (error) {
        if (error.status === 404) return null;
        throw error;
    }
}
