/**
 * How the national and wider region form shows the row a save refused: the control is marked invalid for assistive
 * technology too, with the message tied to it, and both are cleared before the next check (API #1256).
 */
import { describe, it, expect, beforeEach } from 'vitest';

import { markRowProblem, clearRowProblems } from '../formRowProblems.js';

describe('the problem of a refused row', () => {
    let form;

    beforeEach(() => {
        document.body.innerHTML = '<form class="regionalNationalDataForm"><div class="row"><div class="form-group">'
            + '<select class="litEvent litEventDecreeAuthority" id="onTheFly3DecreeAuthority" aria-describedby="hint3"></select>'
            + '</div></div></form>';
        form = document.querySelector('form');
    });

    it('marks the control invalid and ties the message to it', () => {
        const control = form.querySelector('select');

        markRowProblem(control, 'Give the protocol number or the date of the decree.');

        expect(control.classList.contains('is-invalid')).toBe(true);
        expect(control.getAttribute('aria-invalid')).toBe('true');
        const feedback = document.getElementById('onTheFly3DecreeAuthority-problem');
        expect(feedback?.textContent).toBe('Give the protocol number or the date of the decree.');
        expect(feedback?.classList.contains('invalid-feedback')).toBe(true);
        expect(control.getAttribute('aria-describedby')?.split(' ')).toEqual(['hint3', 'onTheFly3DecreeAuthority-problem']);
    });

    it('clears the mark, the message and the tie, keeping what the control was described by', () => {
        const control = form.querySelector('select');
        markRowProblem(control, 'Give the protocol number or the date of the decree.');

        clearRowProblems(form);

        expect(control.classList.contains('is-invalid')).toBe(false);
        expect(control.hasAttribute('aria-invalid')).toBe(false);
        expect(document.getElementById('onTheFly3DecreeAuthority-problem')).toBeNull();
        expect(control.getAttribute('aria-describedby')).toBe('hint3');
    });

    it('marks a control twice with one message only', () => {
        const control = form.querySelector('select');
        markRowProblem(control, 'First.');
        markRowProblem(control, 'Second.');

        expect(form.querySelectorAll('.invalid-feedback')).toHaveLength(1);
        expect(document.getElementById('onTheFly3DecreeAuthority-problem')?.textContent).toBe('Second.');
        expect(control.getAttribute('aria-describedby')?.split(' ')).toEqual(['hint3', 'onTheFly3DecreeAuthority-problem']);
    });
});
