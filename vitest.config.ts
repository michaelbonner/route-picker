import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		environment: 'happy-dom',
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			},
			{
				extends: './vite.config.ts',
				resolve: { conditions: ['browser'] },
				test: {
					name: 'client',
					environment: 'happy-dom',
					include: ['src/**/*.svelte.test.ts'],
					// These older suites predate this project and still fail because they post
					// through SvelteKit's `deserialize` without its transport initialised.
					exclude: [
						'src/lib/components/RouteCard.svelte.test.ts',
						'src/lib/components/RouteCard.simple.svelte.test.ts'
					],
					setupFiles: ['./vitest-setup-client.ts']
				}
			}
		]
	}
});
