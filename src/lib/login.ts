import { authClient } from '#lib/auth-client.ts';

export type LoginProvider = 'google' | 'facebook';

export const PROVIDER_NAMES: Record<LoginProvider, string> = {
	google: 'Google',
	facebook: 'Facebook'
};

/** The answer comes before the browser leaves for the provider. False: it is not going anywhere. */
export async function startLogin(provider: LoginProvider, callbackURL: string): Promise<boolean> {
	try {
		const res = await authClient.signIn.social({ provider, callbackURL });
		return !res.error && !!res.data?.url;
	} catch {
		return false;
	}
}
