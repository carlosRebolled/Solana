// Validación del chat del equipo y de la lluvia de ideas.
import { bool, optionalText, text } from '../lib/validate.js';

export const messageRequest = (body) => text(body.body, { field: 'body', max: 2000, required: true });
export const commentRequest = (body) => text(body.body, { field: 'body', max: 1000, required: true });
export const ideaRequest = (body) => ({ title: text(body.title, { field: 'title', min: 3, max: 120, required: true }), body: text(body.body, { field: 'body', max: 3000 }), closed: bool(body.closed) });
export const beforeRequest = (params) => optionalText(params.get('before'), { field: 'before', max: 80 }) || null;
