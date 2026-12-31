// Cuándo puede ver un equipo un curso: su fecha de inicio y su fecha de fin (el último día abierto), que pone quien dirige. Sin fechas,
// siempre está abierto. La usan el servidor y el campus; el permiso lo decide la base de datos con la misma regla (open_enrollments).

/** «soon»: todavía no abre; «open»: se puede ver; «closed»: ya cerró. Los días son de Costa Rica («2027-01-15»). */
export const windowState = ({ opensOn = null, dueOn = null } = {}, today) => (opensOn && opensOn > today ? 'soon' : dueOn && dueOn < today ? 'closed' : 'open');
/** Qué está mal en las fechas ([español, inglés]), o null. */
export const windowProblem = ({ opensOn, dueOn }) => (opensOn && dueOn && dueOn < opensOn ? ['La fecha de fin tiene que ser igual o posterior a la de inicio.', 'The end date must be on or after the start date.'] : null);
