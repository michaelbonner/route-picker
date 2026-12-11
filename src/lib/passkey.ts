export interface PasskeyError {
	code?: string;
	message?: string;
}

export interface PasskeyDisplayItem {
	name?: string | null;
	authenticatorName?: string | null;
}

export interface PasskeySignInResult {
	ok: boolean;
	error: string | null;
}

const CANCELLED_ERROR_CODES = new Set([
	'ERROR_CEREMONY_ABORTED',
	'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY',
	'AUTH_CANCELLED'
]);

export function isPasskeySupported(): boolean {
	return typeof window !== 'undefined' && typeof window.PublicKeyCredential !== 'undefined';
}

export function isCancelledPasskeyError(code?: string): boolean {
	return Boolean(code && CANCELLED_ERROR_CODES.has(code));
}

export function isFreshSessionError(code?: string): boolean {
	return code === 'SESSION_NOT_FRESH';
}

export function formatPasskeyError(
	error: PasskeyError | null | undefined,
	fallback: string
): string | null {
	if (!error) return null;
	if (isCancelledPasskeyError(error.code)) return null;
	if (isFreshSessionError(error.code)) {
		return 'Your session is too old to add a passkey. Sign in again to continue.';
	}
	if (error.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') {
		return 'This device already has a passkey registered for your account.';
	}
	return error.message?.trim() || fallback;
}

export async function performPasskeySignIn(
	signIn: () => Promise<{ error?: PasskeyError | null }>
): Promise<PasskeySignInResult> {
	if (!isPasskeySupported()) {
		return { ok: false, error: 'Passkeys are not supported in this browser.' };
	}

	try {
		const { error } = await signIn();
		if (error) {
			return {
				ok: false,
				error: formatPasskeyError(error, 'Could not sign in with passkey.')
			};
		}
		return { ok: true, error: null };
	} catch (err) {
		return {
			ok: false,
			error: err instanceof Error ? err.message : 'Could not sign in with passkey.'
		};
	}
}

export function getPasskeyDisplayName(passkey: PasskeyDisplayItem): string {
	const customName = passkey.name?.trim();
	if (customName) return customName;
	const authenticatorName = passkey.authenticatorName?.trim();
	if (authenticatorName) return authenticatorName;
	return 'Passkey';
}
