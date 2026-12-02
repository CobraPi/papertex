// src/services/DropboxAuthService.ts
// Dropbox sign-in and API calls from the browser, with PKCE (Proof Key for
// Code Exchange). Only the app key is used: the app secret never belongs in
// client code. Tokens live in this browser's local storage.
import { t } from '@/i18n';
import { createNamedLogger } from '@/logging';

const moduleLog = createNamedLogger('DropboxAuthService');

/** The Dropbox app registered for the editor (PKCE, no secret). */
export const DROPBOX_APP_KEY = 'o9rtrp329vx86lw';
/** Must be allow-listed in the Dropbox app settings. */
export const DROPBOX_REDIRECT_URI =
	'https://practicalwebtools.com/studio/latex-editor';
export const DROPBOX_SCOPES = [
	'account_info.read',
	'files.content.read',
	'files.content.write',
].join(' ');
/** Refresh the token this long before it expires. */
const EXPIRY_MARGIN_MS = 60_000;

const TOKENS_KEY = 'papertex-dropbox-tokens';
/** Survives the round trip to Dropbox, which reloads the page. */
const PENDING_KEY = 'papertex-dropbox-pending';

export interface DropboxAccount {
	id: string;
	name: string;
	email?: string;
}

export interface DropboxTokens {
	accessToken: string;
	refreshToken?: string;
	expiresAt: number;
	account?: DropboxAccount;
}

interface PendingLogin {
	state: string;
	verifier: string;
	projectId: string;
	returnHash: string;
}

export class DropboxError extends Error {
	status: number;

	constructor(message: string, status = 0) {
		super(message);
		this.name = 'DropboxError';
		this.status = status;
	}
}

const randomString = (bytes: number): string => {
	const values = crypto.getRandomValues(new Uint8Array(bytes));
	let text = '';
	for (const value of values) text += String.fromCharCode(value);
	return btoa(text);
};

export const base64UrlEncode = (bytes: Uint8Array): string => {
	let text = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {
		text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export const base64UrlDecode = (text: string): string => {
	const padded = text.replace(/-/g, '+').replace(/_/g, '/');
	return atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
};

/** A PKCE pair: the verifier is kept for the token exchange, the challenge goes in the link. */
export const createPkcePair = async (): Promise<{ verifier: string; challenge: string }> => {
	const verifier = randomString(32).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
	return { verifier, challenge: base64UrlEncode(new Uint8Array(digest)) };
};

export interface DropboxLoginState {
	nonce: string;
	projectId: string;
	returnHash: string;
}

export const packLoginState = (state: DropboxLoginState): string =>
	base64UrlEncode(new TextEncoder().encode(JSON.stringify(state)));

export const unpackLoginState = (state: string): DropboxLoginState | null => {
	try {
		const parsed = JSON.parse(base64UrlDecode(state)) as Partial<DropboxLoginState>;
		return typeof parsed.nonce === 'string' &&
			typeof parsed.projectId === 'string' &&
			typeof parsed.returnHash === 'string'
			? { nonce: parsed.nonce, projectId: parsed.projectId, returnHash: parsed.returnHash }
			: null;
	} catch {
		return null;
	}
};

export const dropboxAuthorizationUrl = (
	challenge: string,
	state: string,
	redirectUri = DROPBOX_REDIRECT_URI,
): string => {
	const params = new URLSearchParams({
		response_type: 'code',
		client_id: DROPBOX_APP_KEY,
		redirect_uri: redirectUri,
		code_challenge: challenge,
		code_challenge_method: 'S256',
		state,
		token_access_type: 'offline',
		scope: DROPBOX_SCOPES,
	});
	return `https://www.dropbox.com/oauth2/authorize?${params.toString()}`;
};

const readJson = <T>(key: string): T | null => {
	try {
		const raw = localStorage.getItem(key);
		return raw ? (JSON.parse(raw) as T) : null;
	} catch {
		return null;
	}
};

const writeJson = (key: string, value: unknown) => {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// Without storage the sign-in lasts for the session.
	}
};

class DropboxAuthService {
	private tokens: DropboxTokens | null = readJson<DropboxTokens>(TOKENS_KEY);

	get connected(): boolean {
		return this.tokens !== null;
	}

	get account(): DropboxAccount | undefined {
		return this.tokens?.account;
	}

	private saveTokens(tokens: DropboxTokens | null): void {
		this.tokens = tokens;
		if (tokens) writeJson(TOKENS_KEY, tokens);
		else localStorage.removeItem(TOKENS_KEY);
	}

	/** Sends the browser to Dropbox's consent page; the page reloads on return. */
	async startLogin(projectId: string, returnHash: string): Promise<void> {
		const pending = sessionStorage.getItem(PENDING_KEY);
		if (pending) {
			// A sign-in is already on its way back; ignore a second click.
			return;
		}
		const { verifier, challenge } = await createPkcePair();
		const loginState: DropboxLoginState = {
			nonce: randomString(16),
			projectId,
			returnHash,
		};
		const state = packLoginState(loginState);
		sessionStorage.setItem(PENDING_KEY, JSON.stringify({ state, verifier, ...loginState }));
		window.location.href = dropboxAuthorizationUrl(challenge, state);
	}

	/**
	 * Exchanges the code Dropbox sent back for tokens. Returns whether the
	 * sign-in succeeded and whether a project should reopen afterwards.
	 */
	async finishLogin(
		code: string,
		state: string,
	): Promise<{ ok: boolean; reopenProject: boolean; returnHash: string; error?: string }> {
		const raw = sessionStorage.getItem(PENDING_KEY);
		sessionStorage.removeItem(PENDING_KEY);
		const parsed = raw ? (JSON.parse(raw) as PendingLogin) : null;
		if (!parsed || parsed.state !== state || !code) {
			return { ok: false, reopenProject: false, returnHash: '', error: t('The Dropbox sign-in did not match the one started here.') };
		}
		const loginState = unpackLoginState(state);
		try {
			const tokens = await this.exchange({
				grant_type: 'authorization_code',
				code,
				code_verifier: parsed.verifier,
				redirect_uri: DROPBOX_REDIRECT_URI,
			});
			let account: DropboxAccount | undefined;
			try {
				const current = await this.request<DropboxAccountResponse>(
					'https://api.dropboxapi.com/2/users/get_current_account',
					{},
					tokens.accessToken,
				);
				account = {
					id: current.account_id,
					name: current.name?.display_name ?? '',
					email: current.email,
				};
			} catch {
				account = undefined;
			}
			this.saveTokens({
				accessToken: tokens.accessToken,
				refreshToken: tokens.refreshToken,
				expiresAt: Date.now() + tokens.expiresIn * 1000,
				account,
			});
			return { ok: true, reopenProject: true, returnHash: loginState?.returnHash ?? '' };
		} catch (error) {
			moduleLog.error('Dropbox sign-in failed:', error);
			return {
				ok: false,
				reopenProject: loginState !== null,
				returnHash: loginState?.returnHash ?? '',
				error: error instanceof Error ? error.message : t('Dropbox could not be reached.'),
			};
		}
	}

	async disconnect(): Promise<void> {
		const token = this.tokens?.accessToken;
		if (token) {
			try {
				await fetch('https://api.dropboxapi.com/2/auth/token/revoke', {
					method: 'POST',
					headers: { Authorization: `Bearer ${token}` },
				});
			} catch {
				// The token expires on its own.
			}
		}
		this.saveTokens(null);
	}

	private async exchange(body: Record<string, string>): Promise<{
		accessToken: string;
		refreshToken?: string;
		expiresIn: number;
	}> {
		const response = await fetch('https://api.dropboxapi.com/oauth2/token', {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({ ...body, client_id: DROPBOX_APP_KEY }).toString(),
		});
		if (!response.ok) {
			const detail = (await response.json().catch(() => ({}))) as { error_description?: string; error?: string };
			throw new DropboxError(detail.error_description || detail.error || response.statusText, response.status);
		}
		const data = (await response.json()) as {
			access_token: string;
			refresh_token?: string;
			expires_in: number;
		};
		return {
			accessToken: data.access_token,
			refreshToken: data.refresh_token,
			expiresIn: data.expires_in,
		};
	}

	/** A usable access token, refreshed from the stored refresh token when needed. */
	async getAccessToken(): Promise<string> {
		if (!this.tokens) throw new DropboxError(t('Dropbox is not connected.'));
		if (this.tokens.expiresAt - EXPIRY_MARGIN_MS > Date.now()) return this.tokens.accessToken;
		if (!this.tokens.refreshToken) {
			this.saveTokens(null);
			throw new DropboxError(t('Your Dropbox sign-in expired. Connect again.'));
		}
		const refreshed = await this.exchange({
			grant_type: 'refresh_token',
			refresh_token: this.tokens.refreshToken,
		});
		this.saveTokens({
			...this.tokens,
			accessToken: refreshed.accessToken,
			expiresAt: Date.now() + refreshed.expiresIn * 1000,
		});
		return refreshed.accessToken;
	}

	async request<TReturn>(url: string, body: unknown, token?: string): Promise<TReturn> {
		const accessToken = token ?? (await this.getAccessToken());
		const response = await fetch(url, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${accessToken}`,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify(body),
		});
		if (!response.ok) {
			const detail = (await response.json().catch(() => ({}))) as { error_summary?: string; error?: { tag?: string } };
			throw new DropboxError(detail.error_summary || detail.error?.tag || response.statusText, response.status);
		}
		return (await response.json()) as TReturn;
	}

	/** Lists a folder recursively; every entry that is a file. */
	async listFiles(path: string): Promise<{ path: string; modified: number; size: number }[]> {
		const entries: { path: string; modified: number; size: number }[] = [];
		let cursor: string | null = null;
		for (let page = 0; page < 50; page += 1) {
			const result: ListFolderResult = cursor
				? await this.request<ListFolderResult>('https://api.dropboxapi.com/2/files/list_folder/continue', { cursor })
				: await this.request<ListFolderResult>('https://api.dropboxapi.com/2/files/list_folder', {
						path,
						recursive: true,
						limit: 2000,
						include_non_downloadable_files: false,
					});
			for (const entry of result.entries) {
				if (entry['.tag'] !== 'file' || !entry.path_lower) continue;
				entries.push({
					path: entry.path_lower,
					modified: Date.parse(entry.server_modified ?? '') || 0,
					size: entry.size ?? 0,
				});
			}
			if (!result.has_more || !result.cursor) return entries;
			cursor = result.cursor;
		}
		return entries;
	}

	async download(path: string): Promise<Blob> {
		const accessToken = await this.getAccessToken();
		const response = await fetch('https://content.dropboxapi.com/2/files/download', {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${accessToken}`,
				'Dropbox-API-Arg': JSON.stringify({ path }),
			},
		});
		if (!response.ok) throw new DropboxError(response.statusText, response.status);
		return response.blob();
	}

	async createFolder(path: string): Promise<void> {
		try {
			await this.request('https://api.dropboxapi.com/2/files/create_folder_v2', {
				path,
				autorename: false,
			});
		} catch (error) {
			// A folder that exists already is fine; Dropbox answers 409 for it.
			if (!(error instanceof DropboxError && error.status === 409)) throw error;
		}
	}

	async upload(path: string, data: Blob): Promise<void> {
		const accessToken = await this.getAccessToken();
		const response = await fetch('https://content.dropboxapi.com/2/files/upload', {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${accessToken}`,
				'Dropbox-API-Arg': JSON.stringify({ path, mode: 'overwrite', autorename: false, mute: false }),
				'Content-Type': 'application/octet-stream',
			},
			body: data,
		});
		if (!response.ok) {
			const detail = (await response.json().catch(() => ({}))) as { error_summary?: string };
			throw new DropboxError(detail.error_summary || response.statusText, response.status);
		}
	}
}

interface DropboxAccountResponse {
	account_id: string;
	name?: { display_name?: string };
	email?: string;
}

interface ListFolderResult {
	entries: { '.tag': string; path_lower?: string; server_modified?: string; size?: number }[];
	cursor?: string;
	has_more?: boolean;
}

export const dropboxAuthService = new DropboxAuthService();
