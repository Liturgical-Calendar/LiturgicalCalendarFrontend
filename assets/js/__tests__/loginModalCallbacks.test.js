/**
 * The login modal's post-login callbacks (includes/login-modal.php): the action that asked for a
 * sign-in runs once that sign-in succeeds, and is dropped when the modal is dismissed, so that a
 * later sign-in from elsewhere cannot run a save or delete the user walked away from.
 *
 * The modal's script is rendered by PHP and run here as the page runs it. Bootstrap is stubbed with
 * a modal that fires `hide.bs.modal` and `hidden.bs.modal` synchronously, as Bootstrap does for a modal without a
 * transition: the harshest timing for the success path.
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

class ModalStub {
    static instances = new Map();
    static getInstance(element) {
        return ModalStub.instances.get(element) ?? null;
    }
    constructor(element) {
        this.element = element;
        ModalStub.instances.set(element, this);
    }
    show() {
        this.element.dispatchEvent(new Event('show.bs.modal'));
        this.element.dispatchEvent(new Event('shown.bs.modal'));
    }
    hide() {
        this.element.dispatchEvent(new Event('hide.bs.modal'));
        this.element.dispatchEvent(new Event('hidden.bs.modal'));
    }
}

const signIn = async () => {
    document.getElementById('loginUsername').value = 'editor';
    document.getElementById('loginPassword').value = 'secret';
    document.getElementById('loginSubmit').dispatchEvent(new Event('click'));
    await new Promise(resolve => setTimeout(resolve, 0));
};

const dismiss = () => document.getElementById('loginModal').dispatchEvent(new Event('hide.bs.modal'));

beforeAll(() => {
    const html = execFileSync('php', ['-r', 'include "includes/login-modal.php";'], { cwd: ROOT, encoding: 'utf8' });
    globalThis.bootstrap = { Modal: ModalStub, Toast: class { static getOrCreateInstance() { return { show() {}, hide() {} }; } } };
    globalThis.toastr = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
    globalThis.Auth = {
        login: vi.fn().mockResolvedValue({}),
        getMode: () => 'legacy',
        isAuthenticated: () => false,
        isAuthStateKnown: () => true,
        startAutoRefresh: vi.fn()
    };
    const template = document.createElement('template');
    template.innerHTML = html;
    const scripts = Array.from(template.content.querySelectorAll('script'), script => script.remove() ?? script.textContent);
    document.body.append(template.content);
    scripts.forEach(source => window.eval(source));
    document.dispatchEvent(new Event('DOMContentLoaded'));
});

beforeEach(() => {
    window.postLoginCallback = null;
    window.eval('loginSuccessCallback = null');
});

describe('login modal callbacks', () => {
    it('reopens once the fade ends when asked to while the modal is closing, and keeps the callback', async () => {
        const element = document.getElementById('loginModal');
        const show = vi.spyOn(ModalStub.prototype, 'show');
        element.dispatchEvent(new Event('hide.bs.modal'));
        const callback = vi.fn();
        window.eval('showLoginModal')(callback);
        expect(show).not.toHaveBeenCalled();

        element.dispatchEvent(new Event('hidden.bs.modal'));
        expect(show).toHaveBeenCalledTimes(1);
        await signIn();
        expect(callback).toHaveBeenCalledTimes(1);
        show.mockRestore();
    });

    it('gives a prompt reopened during the fade its own sign-in, not one already in flight', async () => {
        const element = document.getElementById('loginModal');
        new ModalStub(element);
        let resolveLogin;
        Auth.login.mockImplementationOnce(() => new Promise(resolve => { resolveLogin = resolve; }));
        document.getElementById('loginUsername').value = 'editor';
        document.getElementById('loginPassword').value = 'secret';
        document.getElementById('loginSubmit').dispatchEvent(new Event('click'));
        // The user cancels; the fade begins, and another action asks for a sign-in during it.
        element.dispatchEvent(new Event('hide.bs.modal'));
        const show = vi.spyOn(ModalStub.prototype, 'show');
        const replacement = vi.fn();
        window.eval('showLoginModal')(replacement);
        // The sign-in typed into the dismissed prompt succeeds before the fade ends.
        resolveLogin({});
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(replacement).not.toHaveBeenCalled();
        element.dispatchEvent(new Event('hidden.bs.modal'));
        expect(show).toHaveBeenCalledTimes(1);
        show.mockRestore();
        await signIn();
        expect(replacement).toHaveBeenCalledTimes(1);
    });

    it('reopens after the fade of a successful sign-in when a new sign-in is asked for meanwhile', async () => {
        await signIn();
        const element = document.getElementById('loginModal');
        // The resumed write is refused again while the modal fades out after the sign-in.
        element.dispatchEvent(new Event('hide.bs.modal'));
        const show = vi.spyOn(ModalStub.prototype, 'show');
        window.eval('showLoginModal')(vi.fn());
        element.dispatchEvent(new Event('hidden.bs.modal'));
        expect(show).toHaveBeenCalledTimes(1);
        show.mockRestore();
        // Dismissed, so its callback does not wait for the next test's sign-in.
        dismiss();
    });

    it('runs the fallback callback once the sign-in succeeds', async () => {
        const callback = vi.fn();
        window.postLoginCallback = callback;
        new ModalStub(document.getElementById('loginModal'));
        await signIn();
        expect(callback).toHaveBeenCalledTimes(1);
        expect(window.postLoginCallback).toBeNull();
    });

    it('runs the callback showLoginModal was given once the sign-in succeeds', async () => {
        const callback = vi.fn();
        window.eval('showLoginModal')(callback);
        await signIn();
        expect(callback).toHaveBeenCalledTimes(1);
    });

    it('drops the fallback callback when the modal is dismissed', async () => {
        const callback = vi.fn();
        window.postLoginCallback = callback;
        dismiss();
        window.eval('showLoginModal')();
        await signIn();
        expect(callback).not.toHaveBeenCalled();
    });

    it('drops the callback of a sign-in still in flight when the modal starts to close', async () => {
        const callback = vi.fn();
        let resolveLogin;
        Auth.login.mockImplementationOnce(() => new Promise(resolve => { resolveLogin = resolve; }));
        window.eval('showLoginModal')(callback);
        document.getElementById('loginUsername').value = 'editor';
        document.getElementById('loginPassword').value = 'secret';
        document.getElementById('loginSubmit').dispatchEvent(new Event('click'));
        dismiss();
        resolveLogin({});
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(callback).not.toHaveBeenCalled();
    });

    it('drops the callback showLoginModal was given when the modal is dismissed', async () => {
        const callback = vi.fn();
        window.eval('showLoginModal')(callback);
        dismiss();
        await signIn();
        expect(callback).not.toHaveBeenCalled();
    });
});
