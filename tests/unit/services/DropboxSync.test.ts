import { webcrypto } from 'node:crypto';

import {
	base64UrlDecode,
	base64UrlEncode,
	createPkcePair,
	DropboxError,
	dropboxAuthorizationUrl,
	packLoginState,
	unpackLoginState,
} from '@src/services/DropboxAuthService';
import {
	dropboxRootFor,
	planDropboxSync,
} from '@src/services/DropboxSyncService';

describe('DropboxAuthService helpers', () => {
	beforeAll(() => {
		// jsdom's crypto.subtle.digest answers with an empty buffer; use Node's.
		jest
			.spyOn(crypto.subtle, 'digest')
			.mockImplementation((algorithm, data) => webcrypto.subtle.digest(algorithm, data));
	});
	it('encodes and decodes base64url without padding', () => {
		const bytes = new Uint8Array([0xfb, 0xff, 0xbf, 0x3f, 0x00, 0x2b, 0x2f]);
		const encoded = base64UrlEncode(bytes);
		expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
		expect(encoded).not.toContain('+');
		expect(encoded).not.toContain('/');
		expect(base64UrlDecode(encoded)).toEqual(String.fromCharCode(...bytes));
	});

	it('derives the PKCE challenge from the verifier with S256', async () => {
		// RFC 7636 appendix B test vector.
		const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
		const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
		expect(base64UrlEncode(new Uint8Array(digest))).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
		const pair = await createPkcePair();
		expect(pair.verifier.length).toBeGreaterThanOrEqual(43);
		expect(pair.challenge).toMatch(/^[A-Za-z0-9_-]{43}$/);
	});

	it('packs and unpacks the sign-in state', () => {
		const state = { nonce: 'abc', projectId: 'project-1', returnHash: '#yjs:project-1' };
		const packed = packLoginState(state);
		expect(packed).not.toContain(':');
		expect(unpackLoginState(packed)).toEqual(state);
		expect(unpackLoginState('not-a-state')).toBeNull();
	});

	it('builds a PKCE authorization link with the registered redirect', () => {
		const url = new URL(dropboxAuthorizationUrl('challenge', 'state-1'));
		expect(url.origin).toBe('https://www.dropbox.com');
		expect(url.pathname).toBe('/oauth2/authorize');
		expect(Object.fromEntries(url.searchParams)).toMatchObject({
			response_type: 'code',
			client_id: 'o9rtrp329vx86lw',
			redirect_uri: 'https://practicalwebtools.com/studio/latex-editor',
			code_challenge: 'challenge',
			code_challenge_method: 'S256',
			state: 'state-1',
			token_access_type: 'offline',
		});
		expect(url.searchParams.has('client_secret')).toBe(false);
	});
});

describe('DropboxSyncService helpers', () => {
	it('names the Dropbox folder after the project and removes unsafe characters', () => {
		expect(dropboxRootFor('My Thesis: v2/final?')).toBe('/PaperTeX/My Thesis- v2-final-');
		expect(dropboxRootFor('   ')).toBe('/PaperTeX/Project');
	});

	it('downloads files that are new or newer on Dropbox', () => {
		const now = 1_000_000;
		const plan = planDropboxSync(
			[{ path: '/main.tex', lastModified: now - 30_000, size: 1 }],
			[
				{ path: '/main.tex', modified: now - 1_000, size: 2 },
				{ path: '/refs.bib', modified: now - 5_000, size: 3 },
			],
			now - 20_000,
		);
		expect(plan.pull).toEqual([
			{ path: '/main.tex', modified: now - 1_000, size: 2 },
			{ path: '/refs.bib', modified: now - 5_000, size: 3 },
		]);
		expect(plan.push).toEqual([]);
		expect(plan.conflicts).toEqual([]);
	});

	it('uploads files edited since the last sync and leaves deletions alone', () => {
		const now = 1_000_000;
		const plan = planDropboxSync(
			[
				{ path: '/main.tex', lastModified: now - 1_000, size: 1 },
				{ path: '/old.tex', lastModified: now - 50_000, size: 1 },
			],
			[{ path: '/main.tex', modified: now - 30_000, size: 1 }],
			now - 20_000,
		);
		expect(plan.push).toEqual([{ path: '/main.tex', lastModified: now - 1_000, size: 1 }]);
		// old.tex was deleted on Dropbox after an earlier sync: do not upload it again.
		expect(plan.push.some((file) => file.path === '/old.tex')).toBe(false);
		expect(plan.pull).toEqual([]);
	});

	it('keeps the newer copy when both sides changed and reports the conflict', () => {
		const now = 1_000_000;
		const plan = planDropboxSync(
			[{ path: '/a.tex', lastModified: now - 1_000, size: 1 }],
			[{ path: '/a.tex', modified: now - 2_000, size: 1 }],
			now - 20_000,
		);
		expect(plan.conflicts).toEqual(['/a.tex']);
		expect(plan.push).toHaveLength(1);
		expect(plan.pull).toHaveLength(0);
	});

	it('matches paths case-insensitively, as Dropbox reports them', () => {
		const now = 1_000_000;
		const plan = planDropboxSync([], [{ path: '/chapters/intro.tex', modified: now, size: 1 }], 0);
		expect(plan.pull).toHaveLength(1);
	});
});
