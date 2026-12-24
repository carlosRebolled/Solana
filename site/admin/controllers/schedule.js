// Elegir o cambiar la fecha de algo que sale solo: artículos y avisos.
import { dialog } from '../core/ui.js';
import { tr } from '../core/language.js';
import { ScheduleProblem, scheduleMoment } from '../../js/schedule-rules.js';
import { inEnglish } from '../../js/server-messages.js';
import { rescheduleForm, scheduleText, untilText } from '../views/schedule.js';

// Escribe en `[data-says]` cuándo saldrá, con el día de la semana, mientras se elige. `on`: si se está programando ahora.
export function saySchedule(form, { ahead, on = () => true, text = (when, until) => tr(`Sale el ${when}, hora de Costa Rica (${until}).`, `It goes out on ${when}, Costa Rica time (${until}).`) }) {
    const says = form.querySelector('[data-says]');
    const draw = () => {
        says.hidden = !on();
        if (says.hidden) return;
        try {
            const moment = scheduleMoment(form.elements.publish_on.value, form.elements.publish_time.value, { ahead });
            says.textContent = text(scheduleText(moment), untilText(moment));
            says.classList.remove('is-bad');
        } catch (error) {
            if (!(error instanceof ScheduleProblem)) throw error;
            says.textContent = tr(error.message, inEnglish(error.message));
            says.classList.add('is-bad');
        }
    };
    form.addEventListener('input', draw);
    form.addEventListener('change', draw);
    draw();
    return draw;
}

// Ventana para cambiar solo la fecha. `save(datos)` guarda; `stop()` deja de programarlo (devuelve si se hizo).
export function reschedule({ save, stop, ahead, ...content }) {
    const box = dialog(rescheduleForm({ ahead, ...content }), { onSubmit: save });
    const form = box.querySelector('form');
    saySchedule(form, { ahead });
    const button = form.querySelector('[data-stop]');
    button.addEventListener('click', async () => { button.disabled = true; try { if (await stop()) box.close(); } finally { button.disabled = false; } });
}
