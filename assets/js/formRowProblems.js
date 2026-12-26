/**
 * How the national and wider region form shows the row a save refused (API #1256). The checks are cross-field
 * (formRowProblem in rowMetadata.js), so the browser's own validation cannot expose them: the control is marked
 * invalid with `aria-invalid`, and the message is shown beside it and tied to it with `aria-describedby`.
 *
 * @module formRowProblems
 */

/** The suffix of the id of a control's problem message. */
const PROBLEM_ID_SUFFIX = '-problem';

/**
 * Marks a control invalid and shows the message beside it, replacing a message it already shows.
 *
 * @param {HTMLElement} control - An input or select with an id
 * @param {string} message - The text to show
 */
export const markRowProblem = (control, message) => {
    const problemId = control.id + PROBLEM_ID_SUFFIX;
    let feedback = document.getElementById(problemId);
    if (feedback === null) {
        feedback = document.createElement('div');
        feedback.id = problemId;
        feedback.className = 'invalid-feedback';
        feedback.dataset.rowProblem = '';
        control.insertAdjacentElement('afterend', feedback);
    }
    feedback.textContent = message;

    control.classList.add('is-invalid');
    control.setAttribute('aria-invalid', 'true');
    const describedBy = (control.getAttribute('aria-describedby') ?? '').split(' ').filter(id => id !== '');
    if (!describedBy.includes(problemId)) {
        control.setAttribute('aria-describedby', [...describedBy, problemId].join(' '));
    }
};

/**
 * Clears every mark and message markRowProblem left in a form, keeping what each control was described by before.
 *
 * @param {ParentNode} form
 */
export const clearRowProblems = form => {
    form.querySelectorAll('[data-row-problem]').forEach(feedback => {
        const control = feedback.id.endsWith(PROBLEM_ID_SUFFIX)
            ? document.getElementById(feedback.id.slice(0, -PROBLEM_ID_SUFFIX.length))
            : null;
        if (control !== null) {
            control.classList.remove('is-invalid');
            control.removeAttribute('aria-invalid');
            const describedBy = (control.getAttribute('aria-describedby') ?? '').split(' ').filter(id => id !== '' && id !== feedback.id);
            if (describedBy.length > 0) {
                control.setAttribute('aria-describedby', describedBy.join(' '));
            } else {
                control.removeAttribute('aria-describedby');
            }
        }
        feedback.remove();
    });
};
