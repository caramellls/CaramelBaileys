import type { ILogger } from '../Utils/logger.js'

export type CaramelLogLevel = 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'silent'

export interface CaramelLogEntry {
	time: string
	level: string
	msg?: string
	obj?: unknown
}

export interface CaramelLoggerOptions {
	/** minimum level to record/emit. default `info`. */
	level?: string
	/** max buffered log entries (ring buffer). default 1000. */
	maxBufferedLogs?: number
	/** truncate strings longer than this. default 2048. */
	maxStringLength?: number
	/** extra keys (case-insensitive substring match) to redact. */
	redactKeys?: string[]
	/** max object nesting depth kept. default 6. */
	maxDepth?: number
	/** forward each recorded entry to a sink (e.g. pino). */
	sink?: (entry: CaramelLogEntry) => void
	/** child bindings merged into `obj`. */
	bindings?: Record<string, unknown>
}

const DEFAULT_REDACT_KEYS = [
	'password',
	'passwd',
	'secret',
	'token',
	'auth',
	'creds',
	'credentials',
	'key',
	'privatekey',
	'private',
	'signature',
	'noisekey',
	'advsecretkey',
	'accesstoken',
	'refreshtoken',
	'apikey',
	'api_key',
	'authorization',
	'cookie'
]

const TRUNCATED_SUFFIX = '…[truncated]'
const REDACTED = '[REDACTED]'

const isRedactKey = (key: string, extra: readonly string[]): boolean => {
	const lower = key.toLowerCase()
	// redact signal `session` data exactly, but not benign `sessionId`
	if (lower === 'session') {
		return true
	}

	return DEFAULT_REDACT_KEYS.some(k => lower.includes(k)) || extra.some(k => lower.includes(k.toLowerCase()))
}

const sanitize = (
	value: unknown,
	key: string | undefined,
	depth: number,
	opts: Required<Pick<CaramelLoggerOptions, 'maxStringLength' | 'maxDepth'>>,
	extraRedact: readonly string[]
): unknown => {
	if (key && isRedactKey(key, extraRedact)) {
		return REDACTED
	}

	if (value === null || value === undefined) {
		return value
	}

	if (typeof value === 'string') {
		return value.length > opts.maxStringLength ? value.slice(0, opts.maxStringLength) + TRUNCATED_SUFFIX : value
	}

	if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
		return typeof value === 'bigint' ? value.toString() : value
	}

	if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
		return `[${Buffer.isBuffer(value) ? 'Buffer' : 'Uint8Array'} ${value.byteLength} bytes]`
	}

	if (depth >= opts.maxDepth) {
		return '[max depth]'
	}

	if (value instanceof Error) {
		return {
			name: value.name,
			message: value.message,
			stack: value.stack ? value.stack.slice(0, opts.maxStringLength) : undefined
		}
	}

	if (Array.isArray(value)) {
		return value.map(item => sanitize(item, key, depth + 1, opts, extraRedact))
	}

	if (typeof value === 'object') {
		const out: Record<string, unknown> = {}
		for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
			out[k] = sanitize(v, k, depth + 1, opts, extraRedact)
		}

		return out
	}

	return String(value)
}

/**
 * `ILogger` (pino-compatible) with a bounded in-memory ring buffer.
 *
 * - never grows unbounded (`maxBufferedLogs`)
 * - redacts sensitive keys (`key`, `secret`, `token`, `creds`, ...)
 * - truncates long strings + deep objects
 * - `clean()` / `clear()` / `flush()` / `getBufferedLogs()`
 * - `startAutoClean(intervalMs)` / `stopAutoClean()`
 * - `child(bindings)`
 */
export class CaramelLogger implements ILogger {
	level: string

	private readonly buffer: CaramelLogEntry[] = []
	private readonly maxBufferedLogs: number
	private readonly maxStringLength: number
	private readonly maxDepth: number
	private readonly redactKeys: readonly string[]
	private readonly sink?: (entry: CaramelLogEntry) => void
	private readonly bindings: Record<string, unknown>
	private autoCleanTimer?: ReturnType<typeof setInterval>

	constructor(options: CaramelLoggerOptions = {}) {
		this.level = options.level ?? 'info'
		this.maxBufferedLogs = options.maxBufferedLogs ?? 1_000
		this.maxStringLength = options.maxStringLength ?? 2_048
		this.maxDepth = options.maxDepth ?? 6
		this.redactKeys = options.redactKeys ?? []
		this.sink = options.sink
		this.bindings = options.bindings ?? {}
	}

	child(obj: Record<string, unknown>): ILogger {
		return new CaramelLogger({
			level: this.level,
			maxBufferedLogs: this.maxBufferedLogs,
			maxStringLength: this.maxStringLength,
			maxDepth: this.maxDepth,
			redactKeys: [...this.redactKeys],
			sink: this.sink,
			bindings: { ...this.bindings, ...obj }
		})
	}

	trace(obj: unknown, msg?: string): void {
		this.record('trace', obj, msg)
	}

	debug(obj: unknown, msg?: string): void {
		this.record('debug', obj, msg)
	}

	info(obj: unknown, msg?: string): void {
		this.record('info', obj, msg)
	}

	warn(obj: unknown, msg?: string): void {
		this.record('warn', obj, msg)
	}

	error(obj: unknown, msg?: string): void {
		this.record('error', obj, msg)
	}

	private record(level: CaramelLogLevel, obj: unknown, msg?: string): void {
		// Allow `logger.info('message')` (string-only) like pino.
		const actualMsg = msg ?? (typeof obj === 'string' ? obj : undefined)
		const actualObj = typeof obj === 'string' && msg === undefined ? undefined : obj

		const merged: Record<string, unknown> =
			actualObj === undefined
				? { ...this.bindings }
				: isPlainObject(actualObj)
					? { ...this.bindings, ...actualObj }
					: { ...this.bindings, value: actualObj }

		const entry: CaramelLogEntry = {
			time: new Date().toISOString(),
			level,
			msg:
				actualMsg !== undefined && actualMsg.length > this.maxStringLength
					? actualMsg.slice(0, this.maxStringLength) + TRUNCATED_SUFFIX
					: actualMsg,
			obj: sanitize(
				merged,
				undefined,
				0,
				{ maxStringLength: this.maxStringLength, maxDepth: this.maxDepth },
				this.redactKeys
			)
		}

		this.buffer.push(entry)
		if (this.buffer.length > this.maxBufferedLogs) {
			this.buffer.splice(0, this.buffer.length - this.maxBufferedLogs)
		}

		this.sink?.(entry)
	}

	/** Buffered entries (copy). */
	getBufferedLogs(): CaramelLogEntry[] {
		return [...this.buffer]
	}

	/** Clear buffered logs; returns number removed. */
	clean(): number {
		const removed = this.buffer.length
		this.buffer.length = 0
		return removed
	}

	/** Clear buffered logs. */
	clear(): void {
		this.buffer.length = 0
	}

	/** Return buffered logs (copy) and clear. */
	flush(): CaramelLogEntry[] {
		const out = [...this.buffer]
		this.buffer.length = 0
		return out
	}

	/** Periodically clear the buffer. */
	startAutoClean(intervalMs: number): void {
		this.stopAutoClean()
		this.autoCleanTimer = setInterval(() => this.clean(), intervalMs)
		// don't keep the process alive just for cleaning
		this.autoCleanTimer.unref?.()
	}

	stopAutoClean(): void {
		if (this.autoCleanTimer) {
			clearInterval(this.autoCleanTimer)
			this.autoCleanTimer = undefined
		}
	}
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' &&
	value !== null &&
	!Array.isArray(value) &&
	!(value instanceof Error) &&
	!Buffer.isBuffer(value) &&
	!(value instanceof Uint8Array)

/** Create a {@link CaramelLogger}. */
export function createCleanLogger(options: CaramelLoggerOptions = {}): CaramelLogger {
	return new CaramelLogger(options)
}
