import { Boom } from '@hapi/boom'
import type { WASocket } from '../index.js'
import type { ConnectionState } from '../Types/index.js'
import { DisconnectReason } from '../Types/index.js'

/** Create a fresh socket (must reuse persisted auth state). */
export type CaramelSocketFactory = () => WASocket | Promise<WASocket>

export interface AutoReconnectOptions {
	/** delay before first reconnect, in ms. default 1000 */
	initialDelayMs?: number
	/** maximum delay between reconnects, in ms. default 30000 */
	maxDelayMs?: number
	/** exponential backoff multiplier. default 2 */
	factor?: number
	/** jitter fraction 0..1 applied to the delay. default 0.2 */
	jitter?: number
	/** maximum reconnect attempts before stopping. default Infinity */
	maxRetries?: number
	/**
	 * Decide whether to reconnect for a given error. Return `false` to stop.
	 * Defaults to reconnecting on everything except {@link NON_RECONNECTABLE_DISCONNECT_REASONS}.
	 */
	shouldReconnect?: (error: unknown, attempt: number) => boolean
	/** disconnect reasons that must not trigger a reconnect. */
	nonReconnectableReasons?: number[]
	/** called before each reconnect attempt with the attempt number + computed delay. */
	onReconnect?: (attempt: number, delayMs: number) => void
	/** called once `maxRetries` is exceeded. */
	onMaxRetries?: (attempts: number) => void
	/** called whenever a new socket is created. */
	onSocket?: (sock: WASocket) => void
	/** called on socket creation failures / unexpected errors. */
	onError?: (error: unknown) => void
	/** called after `stop()` or a non-reconnectable disconnect. */
	onStopped?: () => void
}

export interface AutoReconnectController {
	/** current socket, or `undefined` while (re)connecting */
	getSocket(): WASocket | undefined
	/** stop reconnecting and close the current socket */
	stop(): Promise<void>
	/** number of consecutive reconnect attempts since last successful `open` */
	retryCount(): number
	/** whether `stop()` has been called / reconnecting halted */
	isStopped(): boolean
	/** resolves with a connected socket on next `connection === 'open'` */
	waitForConnection(timeoutMs?: number): Promise<WASocket>
}

/** Disconnect reasons that must not trigger a reconnect. */
export const NON_RECONNECTABLE_DISCONNECT_REASONS: readonly number[] = [
	DisconnectReason.loggedOut,
	DisconnectReason.connectionReplaced,
	DisconnectReason.forbidden,
	DisconnectReason.multideviceMismatch
]

/** Extract a numeric status code from a Boom / Error-like object. */
export function getDisconnectStatusCode(error: unknown): number | undefined {
	if (!error) {
		return undefined
	}

	if (error instanceof Boom) {
		return error.output.statusCode
	}

	const e = error as { output?: { statusCode?: number }; statusCode?: number }
	return e.output?.statusCode ?? e.statusCode
}

/**
 * Wrap a socket factory with automatic reconnection.
 *
 * Reconnects on `connection === 'close'`, with exponential backoff + jitter.
 * Stops on non-reconnectable disconnects (`loggedOut`, `connectionReplaced`,
 * `forbidden`, `multideviceMismatch` by default), reconnects immediately on
 * `restartRequired`, honors `maxRetries`, and `shouldReconnect`. Resets the
 * retry counter on a successful `connection === 'open'`.
 */
export function createAutoReconnectSocket(
	factory: CaramelSocketFactory,
	options: AutoReconnectOptions = {}
): AutoReconnectController {
	const {
		initialDelayMs = 1_000,
		maxDelayMs = 30_000,
		factor = 2,
		jitter = 0.2,
		maxRetries = Number.POSITIVE_INFINITY,
		shouldReconnect,
		nonReconnectableReasons = [...NON_RECONNECTABLE_DISCONNECT_REASONS],
		onReconnect,
		onMaxRetries,
		onSocket,
		onError,
		onStopped
	} = options

	let current: WASocket | undefined
	let currentHandler: ((update: Partial<ConnectionState>) => void) | undefined
	let stopped = false
	let attempts = 0
	let reconnectTimer: ReturnType<typeof setTimeout> | undefined

	type Waiter = {
		resolve: (sock: WASocket) => void
		reject: (err: unknown) => void
		timer?: ReturnType<typeof setTimeout>
	}
	const waiters = new Set<Waiter>()

	const flushWaiters = (sock: WASocket): void => {
		for (const waiter of waiters) {
			if (waiter.timer) {
				clearTimeout(waiter.timer)
			}

			waiter.resolve(sock)
		}

		waiters.clear()
	}

	const backoffDelay = (attempt: number): number => {
		const base = initialDelayMs * Math.pow(factor, attempt - 1)
		const capped = Math.min(maxDelayMs, base)
		if (jitter <= 0) {
			return capped
		}

		const delta = capped * jitter
		return Math.max(0, capped - delta + Math.random() * 2 * delta)
	}

	const detachCurrent = (): void => {
		if (current && currentHandler) {
			current.ev.off('connection.update', currentHandler)
		}

		currentHandler = undefined
	}

	const scheduleReconnect = (error: unknown): void => {
		attempts += 1
		if (attempts > maxRetries) {
			onMaxRetries?.(attempts)
			void stop()
			return
		}

		const immediate = getDisconnectStatusCode(error) === DisconnectReason.restartRequired
		const delayMs = immediate ? 0 : backoffDelay(attempts)
		onReconnect?.(attempts, delayMs)
		reconnectTimer = setTimeout(() => {
			reconnectTimer = undefined
			void start()
		}, delayMs)
	}

	const handleClose = (error: unknown): void => {
		if (stopped) {
			return
		}

		const reason = getDisconnectStatusCode(error)
		let reconnect = true
		if (reason !== undefined && nonReconnectableReasons.includes(reason)) {
			reconnect = false
		}

		if (shouldReconnect) {
			reconnect = shouldReconnect(error, attempts + 1)
		}

		if (!reconnect) {
			void stop()
			return
		}

		scheduleReconnect(error)
	}

	async function start(): Promise<void> {
		if (stopped) {
			return
		}

		detachCurrent()
		current = undefined

		let sock: WASocket
		try {
			sock = await factory()
		} catch (error) {
			onError?.(error)
			scheduleReconnect(error)
			return
		}

		if (stopped) {
			await sock.end(undefined).catch(() => {})
			return
		}

		current = sock
		onSocket?.(sock)

		const handler = (update: Partial<ConnectionState>): void => {
			if (update.connection === 'open') {
				attempts = 0
				flushWaiters(sock)
			} else if (update.connection === 'close') {
				handleClose(update.lastDisconnect?.error)
			}
		}

		currentHandler = handler
		sock.ev.on('connection.update', handler)

		if (sock.ws.isOpen) {
			attempts = 0
			flushWaiters(sock)
		}
	}

	async function stop(): Promise<void> {
		if (stopped) {
			return
		}

		stopped = true
		if (reconnectTimer) {
			clearTimeout(reconnectTimer)
			reconnectTimer = undefined
		}

		detachCurrent()
		const sock = current
		current = undefined

		for (const waiter of waiters) {
			if (waiter.timer) {
				clearTimeout(waiter.timer)
			}

			waiter.reject(new Boom('AutoReconnect stopped', { statusCode: DisconnectReason.connectionClosed }))
		}

		waiters.clear()

		if (sock) {
			try {
				await sock.end(undefined)
			} catch {
				// ignore close errors
			}
		}

		onStopped?.()
	}

	void start()

	return {
		getSocket: () => current,
		stop,
		retryCount: () => attempts,
		isStopped: () => stopped,
		waitForConnection: (timeoutMs?: number) =>
			new Promise<WASocket>((resolve, reject) => {
				const sock = current
				if (sock?.ws.isOpen) {
					resolve(sock)
					return
				}

				const waiter: Waiter = { resolve, reject }
				if (timeoutMs !== undefined) {
					waiter.timer = setTimeout(() => {
						waiters.delete(waiter)
						reject(new Boom('Timed out waiting for connection', { statusCode: DisconnectReason.timedOut }))
					}, timeoutMs)
				}

				waiters.add(waiter)
			})
	}
}
