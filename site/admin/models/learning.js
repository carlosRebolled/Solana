// Subtítulos y preguntas de práctica de una clase.
import { request } from './api.js';

const id = encodeURIComponent;
const captions = (lessonId, language) => `/api/admin/lessons/${id(lessonId)}/captions/${language}`;
const questions = (lessonId) => `/api/admin/lessons/${id(lessonId)}/questions`;

export const Learning = {
    captions: async (lessonId, language) => (await request('GET', captions(lessonId, language))).caption,
    // `data`: { text, updated_at }; sin `updated_at` = no había subtítulos al abrir la ventana.
    saveCaptions: async (lessonId, language, data) => (await request('PUT', captions(lessonId, language), data)).caption,
    removeCaptions: (lessonId, language) => request('DELETE', captions(lessonId, language)),
    questions: async (lessonId) => (await request('GET', questions(lessonId))).questions,
    createQuestion: async (lessonId, data) => (await request('POST', questions(lessonId), data)).question,
    updateQuestion: async (questionId, data) => (await request('PUT', `/api/admin/questions/${id(questionId)}`, data)).question,
    removeQuestion: (questionId) => request('DELETE', `/api/admin/questions/${id(questionId)}`),
    reorderQuestions: (lessonId, ids) => request('PUT', `${questions(lessonId)}/order`, { ids })
};
