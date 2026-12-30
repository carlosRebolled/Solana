// Controlador del negocio con organizaciones: tablero, seguimiento y pagos de cada una, y la propuesta en PDF.
import { toast, busy, dialog, sheet, confirmAction } from '../core/ui.js';
import { tr, lang } from '../core/language.js';
import { Organizations } from '../models/organizations.js';
import { PLANS } from '../../js/organization-plans.js';
import { proposalPaper, receiptPaper } from '../../js/organization-papers.js';
import { saveFile } from '../../js/save-file.js';
import { boardView, followView, marginTable, paymentForm, priceOf, proposalForm, today } from '../views/organization-board.js';

const HOURLY = 'solara-admin-advice-cost'; // solo en este navegador
const hourly = () => { try { return Number(localStorage.getItem(HOURLY)) || 0; } catch { return 0; } };
const cents = (value) => Math.round(Number(value) * 100);

async function download(paper, name) {
    const { statementPdf } = await import('../../js/statements.js');
    saveFile(await statementPdf({ language: lang(), page: (page, total) => tr(`Página ${page} de ${total}`, `Page ${page} of ${total}`), ...paper }), name);
    toast(tr('Documento descargado en PDF.', 'Document downloaded as a PDF.'));
}
const fileName = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'solara';

export function openBoard(board) {
    const box = dialog(boardView(board, hourly()), { wide: true });
    box.querySelector('[name="hourly"]').addEventListener('input', (event) => {
        const value = Math.max(0, Number(event.target.value) || 0);
        try { localStorage.setItem(HOURLY, String(value)); } catch { /* sin almacenamiento, dura lo que la ventana */ }
        box.querySelector('#board-margin').innerHTML = marginTable(board.plans, value);
    });
}

export function openFollow(organization, follow) {
    const box = dialog(followView(organization, follow), { wide: true }).querySelector('#organization-follow');
    const again = async (text) => { toast(text); openFollow(organization, await Organizations.follow(organization.id)); };
    box.addEventListener('change', async ({ target }) => {
        const { step } = target.dataset;
        if (!step) return;
        target.disabled = true;
        try { await Organizations.markStep(organization.id, step, target.checked); toast(tr('Guardado.', 'Saved.')); } catch (error) { target.checked = !target.checked; toast(error.message, true); }
        target.disabled = false;
    });
    box.addEventListener('click', async ({ target }) => {
        const button = target.closest('button');
        if (!button) return;
        const payment = follow.payments.find((row) => row.id === button.closest('[data-payment]')?.dataset.payment);
        if (button.matches('[data-receipt]')) return busy(button, () => download(receiptPaper(organization.name, payment), `solara-${payment.id}.pdf`));
        if (button.matches('[data-pay]')) return sheet(paymentForm(today()), { onSubmit: ({ amount, ...values }) => Organizations.recordPayment(organization.id, { ...values, amount_cents: cents(amount) }), onSaved: () => again(tr('Pago anotado. Quien dirige ya ve su recibo.', 'Payment recorded. The director can see the receipt.')) });
        if (button.matches('[data-void]') && await confirmAction(tr(`Se anula el pago ${payment.id}. Queda en la lista como anulado y quien dirige deja de ver su recibo. No devuelve dinero.`, `Payment ${payment.id} will be voided. It stays in the list as void and the director no longer sees its receipt. It doesn’t return any money.`), tr('Anular', 'Void'))) await busy(button, async () => { await Organizations.voidPayment(organization.id, payment.id); await again(tr('Pago anulado.', 'Payment voided.')); });
    });
}

export function openProposal(organization, courses) {
    const box = dialog(proposalForm(organization, courses), { wide: true, onSubmit: async ({ amount, ...values }) => {
        const titles = [...box.querySelectorAll('[data-track-course]:checked')].map((input) => input.nextElementSibling.textContent.trim());
        await download(proposalPaper({ ...values, cents: cents(amount), courses: titles }), `solara-${tr('propuesta', 'proposal')}-${fileName(values.camp)}.pdf`);
    } });
    const { plan, seats, amount, every } = box.querySelector('form').elements;
    plan.addEventListener('change', () => { seats.value = PLANS[plan.value].seats; every.value = plan.value === 'pilot' ? 'pilot' : 'quarter'; amount.value = priceOf(plan.value); });
    every.addEventListener('change', () => { amount.value = priceOf(plan.value, every.value) || amount.value; });
}
