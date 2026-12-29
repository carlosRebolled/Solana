// La edad de una cuenta. De quien es menor solo se guarda el día en que cumple 18 (users.adult_on).
import { schoolToday } from './courseSale.js';

export const MIN_AGE = 16;
/** El mismo día, tantos años después. Quien nació un 29 de febrero cumple el 1 de marzo si el año no es bisiesto. */
export function yearsAfter(day, years) {
    const [year, month, date] = day.split('-').map(Number);
    return new Date(Date.UTC(year + years, month - 1, date)).toISOString().slice(0, 10);
}
export const isMinor = (user, today = schoolToday()) => Boolean(user?.adult_on) && user.adult_on > today;
/** La cuenta espera: es menor y ninguna organización tiene un permiso aprobado para ella. */
export const isWaiting = (user) => isMinor(user) && !user.permitted;
