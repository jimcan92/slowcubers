import type { Session, User } from 'better-auth';
import type { Profile } from '#lib/server/db/schema.ts';

declare global {
	namespace App {
		interface Locals {
			user: User | null;
			session: Session | null;
			profile: Profile | null;
		}
	}
}

export {};
