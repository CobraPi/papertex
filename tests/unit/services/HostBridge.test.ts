import {
	type BridgeStatus,
	BRIDGE_HOST_SOURCE,
	HostBridgeClient,
	type BridgeTransport,
} from '@src/services/HostBridge';

const STATUS: BridgeStatus = {
	active: true,
	providerId: 'openrouter',
	model: 'm',
	providers: [],
};

/** A client whose "embedding page" is this window. */
const makeClient = () => {
	const sent: Record<string, unknown>[] = [];
	const transport: BridgeTransport = {
		embedded: true,
		origin: window.location.origin,
		hostWindow: () => window,
		send: (message) => {
			sent.push(message as Record<string, unknown>);
		},
	};
	const client = new HostBridgeClient(transport);
	const postFromHost = (message: Record<string, unknown>) => {
		window.dispatchEvent(
			new MessageEvent('message', {
				data: { source: BRIDGE_HOST_SOURCE, ...message },
				origin: transport.origin,
				source: window,
			}),
		);
	};
	return { client, sent, postFromHost };
};

describe('HostBridge', () => {
	it('reports the status the host pushes and notifies subscribers', () => {
		const { client, postFromHost } = makeClient();
		let notified = 0;
		const unsubscribe = client.subscribe(() => {
			notified += 1;
		});
		postFromHost({ kind: 'event', name: 'status', data: { ...STATUS, providerId: 'gemini' } });
		expect(client.available).toBe(true);
		expect(client.status?.providerId).toBe('gemini');
		expect(notified).toBe(1);
		unsubscribe();
	});

	it('ignores messages that are not signed by the host or come from elsewhere', () => {
		const { client, postFromHost } = makeClient();
		postFromHost({ kind: 'event', name: 'status', data: STATUS });
		window.dispatchEvent(
			new MessageEvent('message', {
				data: { source: 'someone-else', kind: 'event', name: 'status', data: {} },
				origin: window.location.origin,
				source: window,
			}),
		);
		window.dispatchEvent(
			new MessageEvent('message', {
				data: { source: BRIDGE_HOST_SOURCE, kind: 'event', name: 'status', data: { ...STATUS, providerId: 'nope' } },
				origin: 'https://elsewhere.example',
				source: window,
			}),
		);
		expect(client.status?.providerId).toBe('openrouter');
	});

	it('sends requests with the app signature and resolves the response', async () => {
		const { client, sent, postFromHost } = makeClient();
		const pending = client.request('byok.status');
		expect(sent[0]).toMatchObject({ source: 'papertex', kind: 'request', method: 'byok.status' });
		expect(typeof sent[0].id).toBe('string');
		postFromHost({ kind: 'response', id: sent[0].id, ok: true, result: STATUS });
		await expect(pending).resolves.toEqual(STATUS);
	});

	it('refuses requests when the app is not embedded', async () => {
		const client = new HostBridgeClient({ embedded: false, origin: 'null', hostWindow: () => null, send: () => undefined });
		await expect(client.request('byok.status')).rejects.toMatchObject({ code: 'not_embedded' });
	});

	it('streams deltas and resolves with the final text and usage', async () => {
		const { client, sent, postFromHost } = makeClient();
		const deltas: string[] = [];
		const handle = client.stream({ messages: [{ role: 'user', content: 'Hi' }], onDelta: (delta) => deltas.push(delta) });
		const request = sent[0];
		expect(request).toMatchObject({ method: 'byok.stream', params: { messages: [{ role: 'user', content: 'Hi' }] } });
		const id = request.id as string;
		postFromHost({ kind: 'delta', id, delta: 'Hel' });
		postFromHost({ kind: 'delta', id, delta: 'lo' });
		postFromHost({ kind: 'response', id, ok: true, result: { text: 'Hello', usage: { inputTokens: 3, outputTokens: 2 } } });
		await expect(handle.promise).resolves.toEqual({ text: 'Hello', usage: { inputTokens: 3, outputTokens: 2 } });
		expect(deltas.join('')).toBe('Hello');
	});

	it('turns an error response into a BridgeError with the provider code', async () => {
		const { client, sent, postFromHost } = makeClient();
		const handle = client.stream({ messages: [{ role: 'user', content: 'Hi' }] });
		postFromHost({ kind: 'response', id: sent[0].id as string, ok: false, error: { code: 'not_configured', message: 'No key' } });
		await expect(handle.promise).rejects.toMatchObject({ code: 'not_configured', message: 'No key' });
	});

	it('cancels a stream through a byok.cancel request', () => {
		const { client, sent } = makeClient();
		const handle = client.stream({ messages: [{ role: 'user', content: 'Hi' }] });
		handle.abort();
		expect(sent[1]).toMatchObject({ method: 'byok.cancel', params: { requestId: sent[0].id } });
	});
});
