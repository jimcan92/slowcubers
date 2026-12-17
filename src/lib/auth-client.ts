import { createAuthClient } from 'better-auth/svelte';

/** Same-origin Better Auth client (`/api/auth/*`). */
export const authClient = createAuthClient();
