import { Boom } from '@hapi/boom'
import type { WASocket } from '../index.js'
import { DisconnectReason } from '../Types/index.js'
import { delay } from '../Utils/generics.js'
import { sanitizePairingCode } from '../Utils/pairing-code.js'

export interface RequestCustomPairingCodeOptions {
	/** time to wait for the socket to be ready (ws open) before giving up, in ms. default 20000 */
	readyTimeoutMs?: number
	/** number of attempts to request the code. default 3 */
	maxRetries?: number
	/** base delay between retries, in ms (multiplied by attempt number). default 1000 */
	retryDelayMs?: number
}

/** Socket surface needed for pairing-code requests. */
export type CaramelPairingSocket = Pick<WASocket, 'requestPairingCode' | 'ws' | 'ev'>

const socketIsReady = (sock: CaramelPairingSocket): boolean => sock.ws.isOpen

/**
 * Wait until the socket's websocket is open (ready to send the pairing `iq`).
 * Rejects with a {@link Boom} 408 on timeout. Uses the `connection.update` event
 * to re-check readiness instead of polling.
 */
export function waitForSocketReady(sock: CaramelPairingSocket, timeoutMs = 20_000): Promise<void> {
	if (socketIsReady(sock)) {
		return Promise.resolve()
	}

	return new Promise<void>((resolve, reject) => {
		const onUpdate = (): void => {
			if (socketIsReady(sock)) {
				cleanup()
				resolve()
			}
		}

		const timer = setTimeout(() => {
			cleanup()
			reject(
				new Boom('Timed out waiting for socket to be ready for pairing', { statusCode: DisconnectReason.timedOut })
			)
		}, timeoutMs)

		const cleanup = (): void => {
			clearTimeout(timer)
			sock.ev.off('connection.update', onUpdate)
		}

		sock.ev.on('connection.update', onUpdate)

		// Re-check in case the socket opened between the first check and listener registration.
		if (socketIsReady(sock)) {
			cleanup()
			resolve()
		}
	})
}

/**
 * Request a pairing code, optionally with a custom 8-character code.
 *
 * Fixes the common "system code pairing invalid" failure: waits for the socket to
 * be ready, normalizes + validates any custom code, and retries transient
 * failures. Custom-code validation errors ({@link Boom} 400) are thrown
 * immediately without retry.
 *
 * Phone number should be bare international digits, e.g. `6281234567890`.
 */
export async function requestCustomPairingCode(
	sock: CaramelPairingSocket,
	phoneNumber: string,
	customPairingCode?: string,
	options: RequestCustomPairingCodeOptions = {}
): Promise<string> {
	const { readyTimeoutMs = 20_000, maxRetries = 3, retryDelayMs = 1_000 } = options

	// Validate the custom code up-front (throws Boom 400); requestPairingCode re-validates.
	const sanitizedCustom = customPairingCode !== undefined ? sanitizePairingCode(customPairingCode) : undefined

	await waitForSocketReady(sock, readyTimeoutMs)

	let lastError: unknown
	for (let attempt = 1; attempt <= maxRetries; attempt++) {
		try {
			return await sock.requestPairingCode(phoneNumber, sanitizedCustom)
		} catch (error) {
			lastError = error

			// Don't retry client errors (invalid phone / invalid custom code).
			if (error instanceof Boom && error.output.statusCode === 400) {
				throw error
			}

			if (attempt < maxRetries) {
				await delay(retryDelayMs * attempt)
			}
		}
	}

	throw lastError instanceof Error
		? lastError
		: new Boom('Failed to request pairing code', { statusCode: DisconnectReason.badSession })
}
