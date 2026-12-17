import { describe, expect, it } from 'vitest';
import { isCrossSiteForm, needsOnboardingRedirect, needsRestoreRedirect } from './security.ts';

describe('needsRestoreRedirect', () => {
	it('lets deleted accounts reach restore, legal pages, APIs and assets only', () => {
		for (const p of [
			'/me/restore',
			'/privacy',
			'/privacy/kids',
			'/terms',
			'/data-deletion',
			'/api/auth/x',
			'/favicon.ico'
		]) {
			expect(needsRestoreRedirect(p), p).toBe(false);
		}
		for (const p of ['/', '/me/settings', '/me/data', '/stats', '/u/someone', '/welcome']) {
			expect(needsRestoreRedirect(p), p).toBe(true);
		}
	});

	it('onboarding exemptions are unchanged', () => {
		expect(needsOnboardingRedirect('/welcome')).toBe(false);
		expect(needsOnboardingRedirect('/me/settings')).toBe(true);
	});
});

describe('isCrossSiteForm', () => {
	const url = new URL('https://cubers.test/me/data');
	const req = (headers: Record<string, string>, method = 'POST') =>
		new Request(url, { method, headers, body: method === 'GET' ? undefined : 'x=1' });

	it('blocks form posts from another origin or with no origin', () => {
		const form = { 'content-type': 'application/x-www-form-urlencoded' };
		expect(isCrossSiteForm(req({ ...form, origin: 'https://evil.test' }), url)).toBe(true);
		expect(isCrossSiteForm(req(form), url)).toBe(true);
		expect(isCrossSiteForm(req({ ...form, origin: 'https://cubers.test' }), url)).toBe(false);
	});

	it('ignores JSON and GET, and exempts the Facebook callback', () => {
		expect(isCrossSiteForm(req({ 'content-type': 'application/json' }), url)).toBe(false);
		expect(isCrossSiteForm(new Request(url), url)).toBe(false);
		const fb = new URL('https://cubers.test/api/facebook/data-deletion');
		const fbReq = new Request(fb, {
			method: 'POST',
			headers: { 'content-type': 'application/x-www-form-urlencoded' },
			body: 'signed_request=x'
		});
		expect(isCrossSiteForm(fbReq, fb)).toBe(false);
	});
});
