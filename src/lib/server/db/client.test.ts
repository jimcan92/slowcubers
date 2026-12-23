import { expect, it } from 'vitest';
import { createDb } from './client.ts';

it('sends one query at a time per connection: the pooler never answers a pipelined one', async () => {
	// Does not connect until the first query.
	const { db, close } = await createDb('postgres://user:pass@127.0.0.1:1/none');
	const { options } = db.$client as { options: { max_pipeline: number } };
	expect(options.max_pipeline).toBe(1);
	await close();
});
