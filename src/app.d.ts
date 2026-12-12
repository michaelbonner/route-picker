// See https://kit.svelte.dev/docs/types#app
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			user: import('better-auth').User | null;
			session: import('better-auth').Session | null;
		}
		// interface PageData {}
		interface PageState {
			// shallow-routed "Drive now" flow; see src/lib/drive-now.ts
			driveNow?: import('#lib/drive-now.js').DriveNowSelection;
		}
		// interface Platform {}
	}
}

export {};
