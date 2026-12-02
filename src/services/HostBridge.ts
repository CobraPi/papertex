// src/services/HostBridge.ts
// The app's end of the message bridge with the site page that embeds it.
// The site (practicalwebtools.com) runs the AI through its BYOK framework;
// the app only exchanges JSON messages with it and never imports site code.
// Messages are accepted from the embedding window only, and only when it is
// the same origin as the app.

export interface BridgeModel {
	id: string;
	label: string;
}

export interface BridgeProvider {
	id: string;
	label: string;
	defaultModel: string;
	/** A key is configured for this provider; the key itself never crosses. */
	hasKey: boolean;
	models: BridgeModel[];
}

export interface BridgeStatus {
	/** A key is active for the selected provider. */
	active: boolean;
	providerId: string;
	model: string;
	providers: BridgeProvider[];
}

export interface ChatMessage {
	role: 'system' | 'user' | 'assistant';
	content: string;
}

export interface StreamOptions {
	messages: ChatMessage[];
	maxTokens?: number;
	providerId?: string;
	model?: string;
	onDelta?: (text: string) => void;
	signal?: AbortSignal;
}

export interface StreamResult {
	text: string;
	usage: { inputTokens?: number; outputTokens?: number } | null;
}

export class BridgeError extends Error {
	code: string;

	constructor(code: string, message: string) {
		super(message);
		this.name = 'BridgeError';
		this.code = code;
	}
}

/** Our messages carry this; the site's bridge only answers these. */
export const BRIDGE_APP_SOURCE = 'papertex';
/** The site signs its messages with this; nothing else is accepted. */
export const BRIDGE_HOST_SOURCE = 'practicalwebtools-byok';

const REQUEST_TIMEOUT_MS = 20_000;

interface PendingRequest {
	resolve: (value: unknown) => void;
	reject: (error: Error) => void;
	onDelta?: (text: string) => void;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null;

/**
 * How the client reaches the embedding page. The default talks to the parent
 * window; tests provide their own.
 */
export interface BridgeTransport {
	/** The app runs inside the site page (or another embedding page). */
	embedded: boolean;
	/** Our origin; requests and responses stay on it. */
	origin: string;
	/** The embedding window, used to check where answers come from. */
	hostWindow: () => Window | null;
	send: (message: unknown) => void;
}

const windowTransport: BridgeTransport = {
	get embedded() {
		return typeof window !== 'undefined' && window.parent !== window;
	},
	get origin() {
		return window.location.origin;
	},
	hostWindow: () =>
		typeof window !== 'undefined' && window.parent !== window
			? window.parent
			: null,
	send: (message) => {
		window.parent.postMessage(message, window.location.origin);
	},
};

export class HostBridgeClient {
	private readonly pending = new Map<string, PendingRequest>();
	private readonly listeners = new Set<() => void>();
	private statusValue: BridgeStatus | null = null;

	constructor(private readonly transport: BridgeTransport = windowTransport) {
		if (typeof window !== 'undefined') {
			window.addEventListener('message', this.handleMessage);
		}
	}

	/** The app runs inside the site page (or another embedding page). */
	get embedded(): boolean {
		return this.transport.embedded;
	}

	/** The embedding page answered a status request with the BYOK bridge. */
	get available(): boolean {
		return this.statusValue !== null;
	}

	get status(): BridgeStatus | null {
		return this.statusValue;
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}

	request<T>(
		method: string,
		params?: Record<string, unknown>,
	): Promise<T> {
		if (!this.embedded) {
			return Promise.reject(
				new BridgeError('not_embedded', 'The AI assistant needs the editor page.'),
			);
		}
		return new Promise<T>((resolve, reject) => {
			const id = crypto.randomUUID();
			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(new BridgeError('timeout', 'The page did not answer.'));
			}, REQUEST_TIMEOUT_MS);
			this.pending.set(id, {
				resolve: (value) => {
					clearTimeout(timer);
					resolve(value as T);
				},
				reject: (error) => {
					clearTimeout(timer);
					reject(error);
				},
			});
			this.transport.send({
				source: BRIDGE_APP_SOURCE,
				kind: 'request',
				id,
				method,
				params,
			});
		});
	}

	async refreshStatus(): Promise<BridgeStatus | null> {		try {
			const status = await this.request<BridgeStatus>('byok.status');
			this.setStatus(status);
			return status;
		} catch {
			return null;
		}
	}

	async select(providerId: string, model: string): Promise<BridgeStatus> {
		const status = await this.request<BridgeStatus>('byok.select', {
			providerId,
			model,
		});
		this.setStatus(status);
		return status;
	}

	openKeyManager(): void {
		void this.request('byok.openKeyManager').catch(() => undefined);
	}

	cancel(requestId: string): void {
		void this.request('byok.cancel', { requestId }).catch(() => undefined);
	}

	stream(options: StreamOptions): { promise: Promise<StreamResult>; abort: () => void } {
		let requestId = '';
		let abortRequested = false;
		const promise = new Promise<StreamResult>((resolve, reject) => {
			if (!this.embedded) {
				reject(
					new BridgeError('not_embedded', 'The AI assistant needs the editor page.'),
				);
				return;
			}
			requestId = crypto.randomUUID();
			this.pending.set(requestId, {
				resolve: (value) => {
					const result = isRecord(value) ? value : {};
					resolve({
						text: typeof result.text === 'string' ? result.text : '',
						usage: isRecord(result.usage)
							? {
									inputTokens:
										typeof result.usage.inputTokens === 'number'
											? result.usage.inputTokens
											: undefined,
									outputTokens:
										typeof result.usage.outputTokens === 'number'
											? result.usage.outputTokens
											: undefined,
								}
							: null,
					});
				},
				reject,
				onDelta: options.onDelta,
			});
			if (options.signal?.aborted) {
				abortRequested = true;
			}
			this.transport.send({
				source: BRIDGE_APP_SOURCE,
				kind: 'request',
				id: requestId,
				method: 'byok.stream',
				params: {
					messages: options.messages,
					maxTokens: options.maxTokens,
					providerId: options.providerId,
					model: options.model,
				},
			});
			if (abortRequested) this.cancel(requestId);
		});
		options.signal?.addEventListener('abort', () => {
			if (requestId) this.cancel(requestId);
		});
		return {
			promise,
			abort: () => {
				if (requestId) this.cancel(requestId);
			},
		};
	}

	private setStatus(status: BridgeStatus) {
		this.statusValue = status;
		this.listeners.forEach((listener) => listener());
	}

	private handleMessage = (event: MessageEvent<unknown>) => {
		const hostWindow = this.transport.hostWindow();
		if (
			hostWindow === null ||
			event.source !== hostWindow ||
			event.origin !== this.transport.origin ||
			!isRecord(event.data) ||
			event.data.source !== BRIDGE_HOST_SOURCE
		) {
			return;
		}
		const data = event.data;
		const id = typeof data.id === 'string' ? data.id : '';
		const pending = id ? this.pending.get(id) : undefined;

		if (data.kind === 'event' && data.name === 'status' && isRecord(data.data)) {
			this.setStatus(data.data as unknown as BridgeStatus);
			return;
		}
		if (!pending) return;

		if (data.kind === 'delta' && typeof data.delta === 'string') {
			pending.onDelta?.(data.delta);
		} else if (data.kind === 'response') {
			this.pending.delete(id);
			if (data.ok) {
				pending.resolve(data.result);
			} else {
				const error = isRecord(data.error) ? data.error : {};
				pending.reject(
					new BridgeError(
						typeof error.code === 'string' ? error.code : 'unknown',
						typeof error.message === 'string'
							? error.message
							: 'The AI request failed.',
					),
				);
			}
		}
	};
}

export const hostBridge = new HostBridgeClient();
