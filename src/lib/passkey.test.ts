import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	formatPasskeyError,
	getPasskeyDisplayName,
	isCancelledPasskeyError,
	isFreshSessionError,
	isPasskeySupported,
	performPasskeySignIn
} from './passkey.js';

describe('passkey helpers', () => {
	describe('isCancelledPasskeyError', () => {
		it('returns true for browser ceremony abort, NotAllowedError passthrough, and auth cancellation codes', () => {
			expect(isCancelledPasskeyError('ERROR_CEREMONY_ABORTED')).toBe(true);
			expect(isCancelledPasskeyError('ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY')).toBe(true);
			expect(isCancelledPasskeyError('AUTH_CANCELLED')).toBe(true);
		});

		it('returns false for other or missing codes', () => {
			expect(isCancelledPasskeyError('AUTHENTICATION_FAILED')).toBe(false);
			expect(isCancelledPasskeyError(undefined)).toBe(false);
			expect(isCancelledPasskeyError('')).toBe(false);
		});
	});

	describe('isFreshSessionError', () => {
		it('returns true only for SESSION_NOT_FRESH', () => {
			expect(isFreshSessionError('SESSION_NOT_FRESH')).toBe(true);
			expect(isFreshSessionError('UNAUTHORIZED')).toBe(false);
			expect(isFreshSessionError(undefined)).toBe(false);
		});
	});

	describe('formatPasskeyError', () => {
		it('returns null when error is absent or cancelled', () => {
			expect(formatPasskeyError(null, 'fallback')).toBeNull();
			expect(formatPasskeyError(undefined, 'fallback')).toBeNull();
			expect(
				formatPasskeyError({ code: 'ERROR_CEREMONY_ABORTED', message: 'aborted' }, 'fb')
			).toBeNull();
			expect(
				formatPasskeyError(
					{
						code: 'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY',
						message: 'The operation either timed out or was not allowed.'
					},
					'fb'
				)
			).toBeNull();
			expect(formatPasskeyError({ code: 'AUTH_CANCELLED', message: 'cancelled' }, 'fb')).toBeNull();
		});

		it('returns a friendly message when the session is not fresh', () => {
			expect(
				formatPasskeyError({ code: 'SESSION_NOT_FRESH', message: 'Session is not fresh' }, 'fb')
			).toBe('Your session is too old to add a passkey. Sign in again to continue.');
		});

		it('returns a friendly message when authenticator is already registered', () => {
			expect(
				formatPasskeyError(
					{ code: 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED', message: 'raw' },
					'fallback'
				)
			).toBe('This device already has a passkey registered for your account.');
		});

		it('returns trimmed error message or fallback', () => {
			expect(
				formatPasskeyError({ code: 'UNKNOWN', message: '  Failed to verify  ' }, 'fallback')
			).toBe('Failed to verify');
			expect(formatPasskeyError({ code: 'UNKNOWN', message: '   ' }, 'fallback')).toBe('fallback');
			expect(formatPasskeyError({ code: 'UNKNOWN' }, 'fallback')).toBe('fallback');
		});
	});

	describe('getPasskeyDisplayName', () => {
		it('prefers custom name, then authenticator name, then generic fallback', () => {
			expect(getPasskeyDisplayName({ name: 'MacBook Pro', authenticatorName: '1Password' })).toBe(
				'MacBook Pro'
			);
			expect(getPasskeyDisplayName({ name: '   ', authenticatorName: '1Password' })).toBe(
				'1Password'
			);
			expect(
				getPasskeyDisplayName({ name: null, authenticatorName: 'Google Password Manager' })
			).toBe('Google Password Manager');
			expect(getPasskeyDisplayName({ name: null, authenticatorName: null })).toBe('Passkey');
			expect(getPasskeyDisplayName({})).toBe('Passkey');
		});
	});

	describe('isPasskeySupported & performPasskeySignIn', () => {
		const originalWindow = globalThis.window;

		afterEach(() => {
			if (originalWindow === undefined) {
				// @ts-expect-error restoring undefined window in node env
				delete globalThis.window;
			} else {
				globalThis.window = originalWindow;
			}
		});

		it('returns false in node without window', () => {
			expect(isPasskeySupported()).toBe(false);
		});

		it('returns true when window.PublicKeyCredential is defined', () => {
			globalThis.window = {
				PublicKeyCredential: function () {}
			} as unknown as Window & typeof globalThis;
			expect(isPasskeySupported()).toBe(true);
		});

		it('returns unsupported error without calling signIn when WebAuthn is unavailable', async () => {
			const signIn = vi.fn();
			const result = await performPasskeySignIn(signIn);

			expect(result).toEqual({
				ok: false,
				error: 'Passkeys are not supported in this browser.'
			});
			expect(signIn).not.toHaveBeenCalled();
		});

		it('returns ok on successful sign-in', async () => {
			globalThis.window = {
				PublicKeyCredential: function () {}
			} as unknown as Window & typeof globalThis;

			const signIn = vi.fn().mockResolvedValue({ error: null });
			const result = await performPasskeySignIn(signIn);

			expect(result).toEqual({ ok: true, error: null });
			expect(signIn).toHaveBeenCalledTimes(1);
		});

		it('suppresses error message when user cancels prompt', async () => {
			globalThis.window = {
				PublicKeyCredential: function () {}
			} as unknown as Window & typeof globalThis;

			const signIn = vi.fn().mockResolvedValue({
				error: { code: 'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY', message: 'Auth cancelled' }
			});
			const result = await performPasskeySignIn(signIn);

			expect(result).toEqual({ ok: false, error: null });
		});

		it('returns formatted error on failure or thrown exception', async () => {
			globalThis.window = {
				PublicKeyCredential: function () {}
			} as unknown as Window & typeof globalThis;

			const failed = await performPasskeySignIn(
				vi.fn().mockResolvedValue({
					error: { code: 'AUTHENTICATION_FAILED', message: 'Invalid passkey' }
				})
			);
			expect(failed).toEqual({ ok: false, error: 'Invalid passkey' });

			const thrown = await performPasskeySignIn(
				vi.fn().mockRejectedValue(new Error('Network down'))
			);
			expect(thrown).toEqual({ ok: false, error: 'Network down' });
		});
	});
});
