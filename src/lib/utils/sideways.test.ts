import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { goSideways, goSidewaysOnTap, leaveSideways } from './sideways.ts';

const doc = {
	fullscreenElement: null as object | null,
	documentElement: { requestFullscreen: vi.fn() },
	exitFullscreen: vi.fn()
};
const orientation = { lock: vi.fn(), unlock: vi.fn() };
const { requestFullscreen } = doc.documentElement;

beforeEach(() => {
	vi.resetAllMocks();
	doc.fullscreenElement = null;
	requestFullscreen.mockImplementation(async () => void (doc.fullscreenElement = {}));
	doc.exitFullscreen.mockImplementation(async () => void (doc.fullscreenElement = null));
	vi.stubGlobal('document', doc);
	vi.stubGlobal('screen', { orientation });
});
afterEach(async () => {
	await leaveSideways();
	vi.unstubAllGlobals();
});

const tap = (keys = {}) =>
	goSidewaysOnTap({ ctrlKey: false, metaKey: false, shiftKey: false, ...keys } as MouseEvent);

describe('sideways', () => {
	it('asks for full screen in the tap itself, then locks, and undoes both', async () => {
		tap();
		expect(requestFullscreen).toHaveBeenCalledOnce();
		await vi.waitFor(() => expect(orientation.lock).toHaveBeenCalledWith('landscape'));
		// The page asks again when it opens.
		await goSideways();
		expect(requestFullscreen).toHaveBeenCalledOnce();
		await leaveSideways();
		expect(orientation.unlock).toHaveBeenCalledOnce();
		expect(doc.exitFullscreen).toHaveBeenCalledOnce();
	});

	it('ignores refusals, and browsers without it', async () => {
		requestFullscreen.mockRejectedValue(new TypeError('no gesture'));
		orientation.lock.mockRejectedValue(new Error('NotSupportedError'));
		await goSideways();
		// The installed app may turn without full screen.
		expect(orientation.lock).toHaveBeenCalledOnce();
		await leaveSideways();
		expect(doc.exitFullscreen).not.toHaveBeenCalled();

		vi.stubGlobal('document', { documentElement: {} });
		vi.stubGlobal('screen', {});
		await goSideways();
		await leaveSideways();
	});

	it('leaves when the page was closed before the browser answered', async () => {
		let answer = () => {};
		requestFullscreen.mockImplementation(
			() =>
				new Promise<void>((r) => {
					answer = () => {
						doc.fullscreenElement = {};
						r();
					};
				})
		);
		const asked = goSideways();
		await leaveSideways();
		answer();
		await asked;
		expect(orientation.lock).not.toHaveBeenCalled();
		expect(doc.fullscreenElement).toBeNull();
	});

	it('leaves the full screen of the user alone, and links opened elsewhere', async () => {
		doc.fullscreenElement = {};
		await leaveSideways();
		expect(doc.exitFullscreen).not.toHaveBeenCalled();
		tap({ ctrlKey: true });
		expect(requestFullscreen).not.toHaveBeenCalled();
	});
});
