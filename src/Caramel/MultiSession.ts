import { Boom } from '@hapi/boom'
import { EventEmitter } from 'node:events'
import type { WASocket } from '../index.js'
import makeWASocket from '../Socket/index.js'
import type { AuthenticationState, UserFacingSocketConfig, WAMessage } from '../Types/index.js'
import type { AnyMessageContent, MiscMessageGenerationOptions } from '../Types/index.js'
import { getDisconnectStatusCode, NON_RECONNECTABLE_DISCONNECT_REASONS } from './AutoReconnect.js'

type MaybePromise<T> = T | Promise<T>

/** Auth state + persistence hook for one session. */
export interface SessionAuth {
	state: AuthenticationState
	/** persist current creds (wired to `creds.update`). */
	saveCreds?: () => MaybePromise<void>
}

/** Resolve auth state for a `sessionId` (e.g. load from DB / file). */
export type MultiSessionAuthProvider = (sessionId: string) => MaybePromise<SessionAuth>

/** Build a socket. Defaults to `makeWASocket`. */
export type MultiSessionSocketFactory = (config: UserFacingSocketConfig) => WASocket

export interface MultiSessionManagerOptions {
	/** required: provide auth state per session. */
	authProvider: MultiSessionAuthProvider
	/** optional socket factory. default `makeWASocket`. */
	socketFactory?: MultiSessionSocketFactory
	/** base socket config merged into every session. */
	socketConfig?: Partial<UserFacingSocketConfig>
	/** recreate a session on `connection === 'close'` unless non-reconnectable. default false */
	autoReconnect?: boolean
	/** reconnect base delay ms. default 1000 */
	reconnectDelayMs?: number
}

export interface SessionInfo {
	sessionId: string
	connected: boolean
	registered: boolean
}

type SessionRecord = {
	sessionId: string
	sock: WASocket
	auth: SessionAuth
	config: Partial<UserFacingSocketConfig>
	destroyed: boolean
}

/**
 * Manage multiple independent WhatsApp sessions in one process.
 *
 * Each session has its own `sessionId`, auth state (via `authProvider`),
 * persistence (`creds.update` → `saveCreds`), and optional auto-reconnect.
 * Extends `EventEmitter`; emits `session.created`, `session.destroyed`,
 * `session.connection`, `session.error`, `creds.update`, and `message`.
 */
export class MultiSessionManager extends EventEmitter {
	private readonly sessions = new Map<string, SessionRecord>()
	private readonly authProvider: MultiSessionAuthProvider
	private readonly socketFactory: MultiSessionSocketFactory
	private readonly socketConfig: Partial<UserFacingSocketConfig>
	private readonly autoReconnect: boolean
	private readonly reconnectDelayMs: number

	constructor(options: MultiSessionManagerOptions) {
		super()
		this.authProvider = options.authProvider
		this.socketFactory = options.socketFactory ?? (config => makeWASocket(config))
		this.socketConfig = options.socketConfig ?? {}
		this.autoReconnect = options.autoReconnect ?? false
		this.reconnectDelayMs = options.reconnectDelayMs ?? 1_000
	}

	/** Create (and connect) a session. Throws {@link Boom} 409 if `sessionId` already exists. */
	async createSession(sessionId: string, config: Partial<UserFacingSocketConfig> = {}): Promise<WASocket> {
		if (this.sessions.has(sessionId)) {
			throw new Boom(`Session "${sessionId}" already exists`, { statusCode: 409 })
		}

		const auth = await this.authProvider(sessionId)
		const sock = this.socketFactory({ ...this.socketConfig, ...config, auth: auth.state })

		const record: SessionRecord = { sessionId, sock, auth, config, destroyed: false }
		this.sessions.set(sessionId, record)

		sock.ev.on('creds.update', async creds => {
			this.emit('creds.update', { sessionId, creds })
			try {
				await auth.saveCreds?.()
			} catch (error) {
				this.emit('session.error', { sessionId, error })
			}
		})

		sock.ev.on('connection.update', update => {
			this.emit('session.connection', { sessionId, ...update })
			if (update.connection === 'close' && !record.destroyed && this.autoReconnect) {
				this.maybeReconnect(record, update.lastDisconnect?.error)
			}
		})

		sock.ev.on('messages.upsert', payload => {
			this.emit('message', { sessionId, ...payload })
		})

		this.emit('session.created', { sessionId })
		return sock
	}

	private maybeReconnect(record: SessionRecord, error: unknown): void {
		const current = this.sessions.get(record.sessionId)
		if (!current || current.destroyed) {
			return
		}

		const reason = getDisconnectStatusCode(error)
		if (reason !== undefined && NON_RECONNECTABLE_DISCONNECT_REASONS.includes(reason)) {
			return
		}

		const sock = record.sock
		setTimeout(() => {
			if (this.sessions.get(record.sessionId)?.sock !== sock) {
				return
			}

			this.reconnect(record).catch(err => this.emit('session.error', { sessionId: record.sessionId, error: err }))
		}, this.reconnectDelayMs)
	}

	private async reconnect(record: SessionRecord): Promise<void> {
		const { sessionId, config } = record
		this.sessions.delete(sessionId)
		try {
			await record.sock.end(undefined)
		} catch {
			// ignore
		}

		await this.createSession(sessionId, config)
	}

	/** Get a session by id. */
	getSession(sessionId: string): WASocket | undefined {
		return this.sessions.get(sessionId)?.sock
	}

	/** List active session ids. */
	listSessions(): string[] {
		return [...this.sessions.keys()]
	}

	/** List active sessions with connection state. */
	listSessionInfo(): SessionInfo[] {
		return [...this.sessions.values()].map(r => ({
			sessionId: r.sessionId,
			connected: r.sock.ws.isOpen,
			registered: Boolean(r.sock.authState.creds.registered)
		}))
	}

	/** Send a message through a session. Throws {@link Boom} 404 if no such session. */
	async sendMessage(
		sessionId: string,
		jid: string,
		content: AnyMessageContent,
		options?: MiscMessageGenerationOptions
	): Promise<WAMessage | undefined> {
		const sock = this.getSession(sessionId)
		if (!sock) {
			throw new Boom(`No session "${sessionId}"`, { statusCode: 404 })
		}

		return sock.sendMessage(jid, content, options ?? {})
	}

	/** Close + remove a session. */
	async destroySession(sessionId: string): Promise<void> {
		const record = this.sessions.get(sessionId)
		if (!record) {
			return
		}

		record.destroyed = true
		this.sessions.delete(sessionId)
		try {
			await record.sock.end(undefined)
		} catch {
			// ignore
		}

		this.emit('session.destroyed', { sessionId })
	}

	/** Close + remove every session. */
	async destroyAll(): Promise<void> {
		await Promise.all([...this.sessions.keys()].map(id => this.destroySession(id)))
	}
}

// Re-exported for callers wiring auto-reconnect manually.
export { NON_RECONNECTABLE_DISCONNECT_REASONS, getDisconnectStatusCode }
