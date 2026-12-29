// Planes para organizaciones: nombre, asientos con los que empieza cada uno y trabajos a la medida por trimestre (`projects`; sin él, no hay un número fijo). Los usan el servidor, el panel y el campus.
export const PLANS = {
    pilot: { es: 'Piloto de 90 días', en: '90-day pilot', seats: 15, days: 90 },
    essential: { es: 'Essential', en: 'Essential', seats: 10, projects: 1 },
    professional: { es: 'Professional', en: 'Professional', seats: 25, projects: 2 },
    institutional: { es: 'Institutional', en: 'Institutional', seats: 50, projects: 4 },
    enterprise: { es: 'Enterprise', en: 'Enterprise', seats: 60 }
};
