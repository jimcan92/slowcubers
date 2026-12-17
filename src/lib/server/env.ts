/**
 * Server environment, read live from process.env.
 *
 * SvelteKit 3 only exposes variables declared with `defineEnvVars` in `src/env.ts` through
 * `$app/env/private` (and the deprecated `$env/dynamic/private`); undeclared ones read as
 * undefined. adapter-node runs with the real process.env, so server code reads it here.
 */
export const env: Readonly<Record<string, string | undefined>> = new Proxy(
	{},
	{
		get: (_, key) => (typeof key === 'string' ? process.env[key] : undefined),
		has: (_, key) => typeof key === 'string' && key in process.env,
		ownKeys: () => Reflect.ownKeys(process.env),
		getOwnPropertyDescriptor: (_, key) =>
			typeof key === 'string' && key in process.env
				? { enumerable: true, configurable: true, value: process.env[key] }
				: undefined
	}
);
