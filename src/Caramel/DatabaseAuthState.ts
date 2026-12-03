import { Mutex } from 'async-mutex'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { proto } from '../../WAProto/index.js'
import type { AuthenticationCreds, AuthenticationState, SignalDataTypeMap } from '../Types/index.js'
import { initAuthCreds } from '../Utils/auth-utils.js'
import { BufferJSON } from '../Utils/generics.js'

type MaybePromise<T> = T | Promise<T>

/**
 * Minimal key-value storage contract for persisting auth state.
 * Values are JSON strings (already `BufferJSON`-encoded). Implement this over
 * any database (SQL, Redis, SQLite, ...); see DOCS.md for a `better-sqlite3` example.
 */
export interface CaramelStorageAdapter {
	/** return the stored value for `key`, or `null`/`undefined` if absent */
	get(key: string): MaybePromise<string | null | undefined>
	/** store `value` under `key` */
	set(key: string, value: string): MaybePromise<void>
	/** remove `key` */
	delete(key: string): MaybePromise<void>
	/** remove every key written by this adapter */
	clear?(): MaybePromise<void>
}

export interface UseDatabaseAuthStateOptions {
	/** key used to store credentials. default `${keyPrefix}creds` */
	credsKey?: string
	/** prefix applied to every storage key. default `caramel:` */
	keyPrefix?: string
}

export interface DatabaseAuthStateResult {
	state: AuthenticationState
	/** persist current credentials */
	saveCreds: () => Promise<void>
	/** clear all persisted auth data */
	clear: () => Promise<void>
}

const DEFAULT_KEY_PREFIX = 'caramel:'

/**
 * Database-backed authentication state, modelled on {@link useMultiFileAuthState}.
 *
 * Pass any {@link CaramelStorageAdapter}. The returned `state` plugs straight into
 * `makeWASocket`/`makeFastWASocket`; call `saveCreds` on `creds.update`.
 *
 * ```js
 * const { state, saveCreds } = await useDatabaseAuthState(myStore, { keyPrefix: 'wa:session1:' })
 * const sock = makeWASocket({ auth: state })
 * sock.ev.on('creds.update', saveCreds)
 * ```
 */
export async function useDatabaseAuthState(
	store: CaramelStorageAdapter,
	options: UseDatabaseAuthStateOptions = {}
): Promise<DatabaseAuthStateResult> {
	const keyPrefix = options.keyPrefix ?? DEFAULT_KEY_PREFIX
	const credsKey = options.credsKey ?? `${keyPrefix}creds`
	const keyPrefixKeys = `${keyPrefix}key:`

	const keyFor = (type: keyof SignalDataTypeMap, id: string): string => `${keyPrefixKeys}${type}:${id}`

	const readStored = async (key: string): Promise<unknown> => {
		const raw = await store.get(key)
		if (raw === null || raw === undefined || raw === '') {
			return undefined
		}

		try {
			return JSON.parse(raw, BufferJSON.reviver)
		} catch {
			return undefined
		}
	}

	let creds: AuthenticationCreds = (await readStored(credsKey)) as AuthenticationCreds
	if (!creds) {
		creds = initAuthCreds()
	}

	const writeCreds = async (): Promise<void> => {
		await store.set(credsKey, JSON.stringify(creds, BufferJSON.replacer))
	}

	const state: AuthenticationState = {
		creds,
		keys: {
			get: async (type, ids) => {
				const data: { [id: string]: SignalDataTypeMap[typeof type] } = {}
				await Promise.all(
					ids.map(async id => {
						let value = (await readStored(keyFor(type, id))) as SignalDataTypeMap[typeof type] | undefined
						if (value !== undefined && value !== null) {
							if (type === 'app-state-sync-key') {
								value = proto.Message.AppStateSyncKeyData.fromObject(
									value as proto.Message.IAppStateSyncKeyData
								) as unknown as SignalDataTypeMap[typeof type]
							}

							data[id] = value
						}
					})
				)

				return data
			},
			set: async data => {
				const ops: Promise<void>[] = []
				for (const category in data) {
					const type = category as keyof SignalDataTypeMap
					const entries = data[type]
					if (!entries) {
						continue
					}

					for (const id in entries) {
						const value = entries[id]
						const key = keyFor(type, id)
						if (value) {
							ops.push(Promise.resolve(store.set(key, JSON.stringify(value, BufferJSON.replacer))))
						} else {
							ops.push(Promise.resolve(store.delete(key)))
						}
					}
				}

				await Promise.all(ops)
			}
		}
	}

	return {
		state,
		saveCreds: writeCreds,
		clear: async () => {
			await store.clear?.()
		}
	}
}

/** In-memory {@link CaramelStorageAdapter} (non-persistent). */
export function createMemoryStorage(): CaramelStorageAdapter {
	const map = new Map<string, string>()
	return {
		get: key => map.get(key),
		set: (key, value) => {
			map.set(key, value)
		},
		delete: key => {
			map.delete(key)
		},
		clear: () => {
			map.clear()
		}
	}
}

/**
 * Single-file JSON {@link CaramelStorageAdapter}. The file holds a flat
 * `{ key: value }` map of JSON strings. Writes are serialized with a mutex and
 * written atomically (temp file + rename). Handy for tests / small bots; use a
 * real database in production.
 */
export function createJsonFileStorage(filePath: string): CaramelStorageAdapter {
	const mutex = new Mutex()

	const readAll = async (): Promise<Record<string, string>> => {
		try {
			const raw = await readFile(filePath, 'utf-8')
			const parsed: unknown = JSON.parse(raw)
			if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
				return parsed as Record<string, string>
			}

			return {}
		} catch {
			return {}
		}
	}

	const writeAll = async (map: Record<string, string>): Promise<void> => {
		await mkdir(dirname(filePath), { recursive: true })
		const tmp = `${filePath}.tmp`
		await writeFile(tmp, JSON.stringify(map))
		await rename(tmp, filePath)
	}

	return {
		get: key => mutex.runExclusive(async () => (await readAll())[key]),
		set: (key, value) =>
			mutex.runExclusive(async () => {
				const map = await readAll()
				map[key] = value
				await writeAll(map)
			}),
		delete: key =>
			mutex.runExclusive(async () => {
				const map = await readAll()
				delete map[key]
				await writeAll(map)
			}),
		clear: () => mutex.runExclusive(async () => writeAll({}))
	}
}
