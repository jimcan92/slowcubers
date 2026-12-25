import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/** Its sections are pages of their own now, with a card each on /more. */
export const GET: RequestHandler = ({ url }) => redirect(307, '/more' + url.search);
