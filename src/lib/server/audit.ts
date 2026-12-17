import { createHash } from 'node:crypto';
import { env } from './env.ts';
import { schema, type Db } from './db/index.ts';

/** Salted SHA-256 of an IP so abuse can be correlated without storing the address. */
export function hashIp(ip: string | null | undefined): string | null {
	if (!ip) return null;
	const salt = env.IP_HASH_SALT || env.BETTER_AUTH_SECRET || 'slowcubers-dev-ip-salt';
	return createHash('sha256').update(`${salt}:${ip}`).digest('base64url').slice(0, 32);
}

export function clientIp(request: Request, fallback?: () => string): string | null {
	const h = request.headers;
	const forwarded = h.get('cf-connecting-ip') ?? h.get('x-forwarded-for')?.split(',')[0]?.trim();
	if (forwarded) return forwarded;
	try {
		return fallback?.() ?? null;
	} catch {
		return null;
	}
}

export interface AuditEntry {
	actorId: string | null;
	action: string;
	target?: string | null;
	ip?: string | null;
}

export async function audit(db: Db, entry: AuditEntry): Promise<void> {
	await db.insert(schema.auditLog).values({
		actorId: entry.actorId,
		action: entry.action,
		target: entry.target ?? null,
		ipHash: hashIp(entry.ip)
	});
}
