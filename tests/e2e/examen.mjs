// Deja aprobado el quiz de ejemplo del curso «campo» en la demostración: sin aprobarlo no hay certificado.
export async function passExam(page) {
    await page.waitForLoadState('networkidle');
    await page.evaluate(async () => {
        const { changeDemoWork } = await import(new URL('./js/demo-coursework.js', location.origin).href);
        changeDemoWork((data) => {
            const now = new Date().toISOString();
            const example = data.submissions.find((row) => row.id === 'demo-s1');
            data.submissions.push({ ...example, sample: undefined, id: 'prueba-examen', number: 'SW-PRUEBA', user_id: 'demo', grade: 100, points: example.max_points, submitted_at: now, created_at: now, updated_at: now, graded_at: now });
        });
    });
}
