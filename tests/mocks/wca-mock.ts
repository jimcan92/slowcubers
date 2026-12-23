// Mock of the WCA OAuth + API endpoints SlowCubers uses (claim flow, results export and records).
// Run: tsx tests/mocks/wca-mock.ts   (port WCA_MOCK_PORT, default 4319)
//
// Pick the WCA user the next login returns (cookie on the mock's own host):
//   GET /mock/as?wca_id=2019DELA01   a user with that WCA ID
//   GET /mock/as?wca_id=none         a WCA account without a WCA ID
//   GET /mock/as?fail=1              /oauth/token answers 500 (WCA unreachable)
//   GET /mock/as?deny=1              /oauth/authorize redirects back with error=access_denied
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MOCK_CLIENT_ID = 'mock-wca-client';
export const MOCK_CLIENT_SECRET = 'mock-wca-secret';
export const MOCK_EXPORT_DATE = '2026-12-10T00:30:33Z';

const here = dirname(fileURLToPath(import.meta.url));
export const FIXTURE_DIR = resolve(here, '../fixtures/wca');

/** The records API answer: values that match the fixture export, plus retired events. */
export const fixtureRecords = () =>
	JSON.parse(readFileSync(join(FIXTURE_DIR, 'records.json'), 'utf8'));

interface MockUser {
	wcaId: string | null;
	fail: boolean;
	deny: boolean;
}

interface Grant {
	user: MockUser;
	challenge: string;
	redirectUri: string;
	clientId: string;
}

/** Stable WCA user id for a WCA ID, so the same person gets the same id on every login. */
export function mockWcaUserId(wcaId: string | null): number {
	if (!wcaId) return 999_001;
	let h = 7;
	for (const c of wcaId) h = (h * 31 + c.charCodeAt(0)) % 900_000;
	return 100_000 + h;
}

/** Zips the fixture export into a temp dir with tests/fixtures/wca/build.sh. */
export function buildFixtureZip(sourceDir = FIXTURE_DIR): string {
	const out = join(mkdtempSync(join(tmpdir(), 'wca-fixture-')), 'export.tsv.zip');
	const r = spawnSync('bash', [join(FIXTURE_DIR, 'build.sh'), out, sourceDir], {
		encoding: 'utf8'
	});
	if (r.status !== 0) throw new Error(`build.sh failed: ${r.stderr}`);
	return out;
}

const b64url = (buf: Buffer) => buf.toString('base64url');

function cookies(req: IncomingMessage): Record<string, string> {
	const out: Record<string, string> = {};
	for (const part of (req.headers.cookie ?? '').split(';')) {
		const i = part.indexOf('=');
		if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
	}
	return out;
}

async function body(req: IncomingMessage): Promise<string> {
	let data = '';
	for await (const chunk of req) {
		data += chunk;
		if (data.length > 10_000) break;
	}
	return data;
}

function send(res: ServerResponse, status: number, payload: unknown, headers = {}) {
	const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
	res.writeHead(status, {
		'content-type': typeof payload === 'string' ? 'text/plain' : 'application/json',
		...headers
	});
	res.end(text);
}

export interface WcaMockOptions {
	port?: number;
	host?: string;
	zipPath?: string;
	exportDate?: string;
	clientId?: string;
	clientSecret?: string;
}

export interface WcaMock {
	server: Server;
	url: string;
	/** Changes what /api/v0/export/public announces (tests of re-imports). */
	setExport: (exportDate: string, zipPath: string) => void;
	/** Changes what /api/v0/records answers. */
	setRecords: (payload: unknown, status?: number) => void;
	close: () => Promise<void>;
}

export async function startWcaMock(opts: WcaMockOptions = {}): Promise<WcaMock> {
	const clientId = opts.clientId ?? MOCK_CLIENT_ID;
	const clientSecret = opts.clientSecret ?? MOCK_CLIENT_SECRET;
	let exportDate = opts.exportDate ?? MOCK_EXPORT_DATE;
	let zipPath = opts.zipPath ?? buildFixtureZip();
	let records = { payload: fixtureRecords() as unknown, status: 200 };
	const grants = new Map<string, Grant>();
	const tokens = new Map<string, MockUser>();
	let base = '';

	const server = createServer(async (req, res) => {
		const url = new URL(req.url ?? '/', base || 'http://127.0.0.1');
		try {
			if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, 'ok');

			if (req.method === 'GET' && url.pathname === '/mock/as') {
				const wcaId = url.searchParams.get('wca_id');
				const user: MockUser = {
					wcaId: wcaId && wcaId !== 'none' ? wcaId : null,
					fail: url.searchParams.get('fail') === '1',
					deny: url.searchParams.get('deny') === '1'
				};
				const value = encodeURIComponent(JSON.stringify(user));
				return send(res, 200, 'ok', { 'set-cookie': `mock_user=${value}; Path=/; SameSite=Lax` });
			}

			if (req.method === 'GET' && url.pathname === '/oauth/authorize') {
				const p = url.searchParams;
				const redirectUri = p.get('redirect_uri') ?? '';
				if (p.get('client_id') !== clientId || !redirectUri) return send(res, 400, 'bad client');
				if (p.get('response_type') !== 'code' || p.get('scope') !== 'public') {
					return send(res, 400, 'bad request');
				}
				if (p.get('code_challenge_method') !== 'S256' || !p.get('code_challenge')) {
					return send(res, 400, 'pkce required');
				}
				let user: MockUser = { wcaId: '2019DELA01', fail: false, deny: false };
				try {
					user = { ...user, ...JSON.parse(cookies(req).mock_user ?? '{}') };
				} catch {
					/* default user */
				}
				const back = new URL(redirectUri);
				back.searchParams.set('state', p.get('state') ?? '');
				if (user.deny) {
					back.searchParams.set('error', 'access_denied');
				} else {
					const code = b64url(randomBytes(16));
					grants.set(code, {
						user,
						challenge: p.get('code_challenge')!,
						redirectUri,
						clientId
					});
					back.searchParams.set('code', code);
				}
				res.writeHead(302, { location: back.toString() });
				return res.end();
			}

			if (req.method === 'POST' && url.pathname === '/oauth/token') {
				const form = new URLSearchParams(await body(req));
				const grant = grants.get(form.get('code') ?? '');
				if (form.get('client_id') !== clientId || form.get('client_secret') !== clientSecret) {
					return send(res, 401, { error: 'invalid_client' });
				}
				if (!grant || form.get('grant_type') !== 'authorization_code') {
					return send(res, 400, { error: 'invalid_grant' });
				}
				grants.delete(form.get('code')!);
				if (grant.user.fail) return send(res, 500, { error: 'server_error' });
				if (form.get('redirect_uri') !== grant.redirectUri) {
					return send(res, 400, { error: 'invalid_grant' });
				}
				const verifier = form.get('code_verifier') ?? '';
				if (b64url(createHash('sha256').update(verifier).digest()) !== grant.challenge) {
					return send(res, 400, { error: 'invalid_grant', detail: 'pkce' });
				}
				const token = b64url(randomBytes(24));
				tokens.set(token, grant.user);
				return send(res, 200, { access_token: token, token_type: 'Bearer', scope: 'public' });
			}

			if (req.method === 'GET' && url.pathname === '/api/v0/me') {
				const auth = req.headers.authorization ?? '';
				const user = tokens.get(auth.replace(/^Bearer /, ''));
				if (!user) return send(res, 401, { error: 'unauthorized' });
				return send(res, 200, {
					me: {
						id: mockWcaUserId(user.wcaId),
						wca_id: user.wcaId,
						name: user.wcaId ? `Mock ${user.wcaId}` : 'Mock Newcomer',
						country_iso2: 'PH'
					}
				});
			}

			if (req.method === 'GET' && url.pathname === '/api/v0/export/public') {
				return send(res, 200, {
					export_date: exportDate,
					export_version: 'v2.0.2',
					sql_url: `${base}/export/sql.zip`,
					tsv_url: `${base}/export/tsv.zip`,
					tsv_filesize_bytes: statSync(zipPath).size
				});
			}

			if (req.method === 'GET' && url.pathname === '/api/v0/records') {
				return send(res, records.status, records.payload);
			}

			if (req.method === 'GET' && url.pathname === '/export/tsv.zip') {
				res.writeHead(200, {
					'content-type': 'application/zip',
					'content-length': statSync(zipPath).size
				});
				createReadStream(zipPath).pipe(res);
				return;
			}

			send(res, 404, 'not found');
		} catch (err) {
			send(res, 500, String(err));
		}
	});

	const host = opts.host ?? '127.0.0.1';
	await new Promise<void>((ok) => server.listen(opts.port ?? 0, host, ok));
	const addr = server.address();
	const port = typeof addr === 'object' && addr ? addr.port : opts.port;
	base = `http://${host}:${port}`;

	return {
		server,
		url: base,
		setExport: (date, zip) => {
			exportDate = date;
			zipPath = zip;
		},
		setRecords: (payload, status = 200) => {
			records = { payload, status };
		},
		close: () => new Promise<void>((ok) => server.close(() => ok()))
	};
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const mock = await startWcaMock({ port: Number(process.env.WCA_MOCK_PORT || 4319) });
	console.log(`wca mock on ${mock.url}`);
}
