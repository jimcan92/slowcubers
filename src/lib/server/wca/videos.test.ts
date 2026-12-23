import { describe, expect, it } from 'vitest';
import { youtubeId } from './videos.ts';

const ID = 'a1B2-c3_D4e';

describe('youtubeId', () => {
	it.each([
		`https://www.youtube.com/watch?v=${ID}`,
		`https://youtube.com/watch?t=5&v=${ID}&list=abc`,
		`https://m.youtube.com/watch?v=${ID}`,
		`https://youtu.be/${ID}?si=xyz`,
		`https://www.youtube.com/shorts/${ID}`,
		`https://www.youtube.com/embed/${ID}?start=3`,
		`https://www.youtube-nocookie.com/embed/${ID}`
	])('accepts %s', (url) => expect(youtubeId(url)).toBe(ID));

	it.each([
		'',
		ID,
		'https://www.youtube.com/watch',
		'https://www.youtube.com/watch?v=short',
		`https://www.youtube.com/watch?v=${ID}x`,
		`https://www.youtube.com/embed/${ID}/more`,
		`https://www.youtube.com/channel/${ID}`,
		`https://youtube.com.evil.test/watch?v=${ID}`,
		`https://evil.test/watch?v=${ID}`,
		`https://youtube.com@evil.test/watch?v=${ID}`,
		`javascript:alert(1)//youtu.be/${ID}`,
		'https://youtu.be/"><script>a'
	])('rejects %s', (url) => expect(youtubeId(url)).toBeNull());
});
