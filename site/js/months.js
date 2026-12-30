// Meses («2026-12») en hora de Costa Rica: los usan el rendimiento del blog y las metas de ingresos.
import { schoolDay } from './school-time.js';

export const isMonth = (value) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value ?? '');
export const thisMonth = (now = new Date()) => schoolDay(now).slice(0, 7);
export function moveMonth(month, step) {
    const date = new Date(`${month}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + step);
    return date.toISOString().slice(0, 7);
}
export const monthBefore = (month) => moveMonth(month, -1);
/** El último mes completo. */
export const pastMonth = (now = new Date()) => monthBefore(thisMonth(now));
