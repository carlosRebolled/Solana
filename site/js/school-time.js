// La hora de la escuela: Costa Rica, UTC−6 todo el año. Los momentos se guardan en UTC y los días y horarios de la escuela, en su
// hora («2026-08-03», «09:00»). Lo usan el servidor y el sitio, para que un día empiece igual en todas partes.
export const SCHOOL_ZONE = 'America/Costa_Rica';
const DAY = 864e5;
export const SCHOOL_OFFSET = 6 * 36e5; // lo que le falta a Costa Rica para UTC, en milisegundos

const there = (moment) => new Date(new Date(moment).getTime() - SCHOOL_OFFSET).toISOString();

// El día y la hora en Costa Rica de un momento (texto ISO, Date o milisegundos).
export const schoolDay = (moment = Date.now()) => there(moment).slice(0, 10);
export const schoolTime = (moment) => there(moment).slice(11, 16);
// El momento, en UTC, de un día y una hora de la escuela.
export const schoolMoment = (day, time) => new Date(Date.parse(`${day}T${time}:00.000Z`) + SCHOOL_OFFSET).toISOString();
export const plusDays = (day, days) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
