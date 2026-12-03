import NodeCache from '@cacheable/node-cache'
import type { proto } from '../../WAProto/index.js'
import type { WASocket } from '../index.js'
import makeWASocket from '../Socket/index.js'
import type { SocketConfig, UserFacingSocketConfig } from '../Types/index.js'
import type { CacheStore, GroupMetadata, PossiblyExtendedCacheStore, WAMessageKey } from '../Types/index.js'
import { makeCacheableSignalKeyStore } from '../Utils/auth-utils.js'

export { makeCacheableSignalKeyStore }

/** Performance-oriented defaults layered under user config. */
export const FAST_RESPONSE_DEFAULTS = {
	/** don't pull full history */
	syncFullHistory: false,
	/** don't mark online (fewer presence packets) */
	markOnlineOnConnect: false,
	/** recreate failed sessions automatically */
	enableAutoSessionRecreation: true,
	/** cache recent messages for retry handling */
	enableRecentMessageCache: true,
	/** snappier retries */
	retryRequestDelayMs: 100,
	maxMsgRetryCount: 3,
	/** faster connect, shorter query timeout */
	connectTimeoutMs: 15_000,
	keepAliveIntervalMs: 20_000,
	defaultQueryTimeoutMs: 30_000,
	/** shorter transaction retries */
	transactionOpts: { maxCommitRetries: 3, delayBetweenTriesMs: 500 }
} satisfies Partial<SocketConfig>

export interface FastCaches {
	msgRetryCounterCache: CacheStore
	userDevicesCache: PossiblyExtendedCacheStore
	callOfferCache: CacheStore
	placeholderResendCache: CacheStore
	mediaCache: CacheStore
}

/** Create in-memory `@cacheable/node-cache` instances for the hot caches. */
export function createFastCaches(): FastCaches {
	const make = (stdTTL: number): CacheStore =>
		new NodeCache({ stdTTL, useClones: false, deleteOnExpire: true }) as unknown as CacheStore

	return {
		msgRetryCounterCache: make(60 * 60),
		userDevicesCache: make(5 * 60) as PossiblyExtendedCacheStore,
		callOfferCache: make(5 * 60),
		placeholderResendCache: make(60 * 60),
		mediaCache: make(5 * 60)
	}
}

const messageKeyCacheKey = (key: WAMessageKey): string =>
	`${key.remoteJid ?? ''}|${key.id ?? ''}|${key.participant ?? ''}|${key.fromMe ? '1' : '0'}`

/**
 * Wrap `getMessage` with a cache. `undefined` results are not cached.
 * Cache key is `remoteJid|id|participant|fromMe`.
 */
export function wrapGetMessageWithCache(
	getMessage: SocketConfig['getMessage'],
	cache: CacheStore,
	ttlSeconds?: number
): SocketConfig['getMessage'] {
	return async key => {
		const cacheKey = `msg:${messageKeyCacheKey(key)}`
		const cached = await cache.get<proto.IMessage>(cacheKey)
		if (cached !== undefined && cached !== null) {
			return cached
		}

		const result = await getMessage(key)
		if (result) {
			if (ttlSeconds !== undefined) {
				// NodeCache supports ttl on set; CacheStore type doesn't, so best-effort.
				await (cache.set as (k: string, v: unknown, ttl?: number) => unknown)(cacheKey, result, ttlSeconds)
			} else {
				await cache.set(cacheKey, result)
			}
		}

		return result
	}
}

/** Wrap `cachedGroupMetadata` with a per-JID cache. `undefined` results are not cached. */
export function wrapCachedGroupMetadata(
	cachedGroupMetadata: SocketConfig['cachedGroupMetadata'],
	cache: CacheStore,
	ttlSeconds?: number
): SocketConfig['cachedGroupMetadata'] {
	return async jid => {
		const cacheKey = `group:${jid}`
		const cached = await cache.get<GroupMetadata>(cacheKey)
		if (cached !== undefined && cached !== null) {
			return cached
		}

		const result = await cachedGroupMetadata(jid)
		if (result) {
			if (ttlSeconds !== undefined) {
				await (cache.set as (k: string, v: unknown, ttl?: number) => unknown)(cacheKey, result, ttlSeconds)
			} else {
				await cache.set(cacheKey, result)
			}
		}

		return result
	}
}

/**
 * Merge {@link FAST_RESPONSE_DEFAULTS}, allocate hot caches, wrap `auth.keys`
 * with {@link makeCacheableSignalKeyStore}, and cache `getMessage` /
 * `cachedGroupMetadata`. User-provided values always win.
 */
export function applyFastResponseDefaults(config: UserFacingSocketConfig): UserFacingSocketConfig {
	const caches = createFastCaches()
	const getMessageCache = new NodeCache({ stdTTL: 60 * 60, useClones: false }) as unknown as CacheStore
	const groupMetadataCache = new NodeCache({ stdTTL: 60, useClones: false }) as unknown as CacheStore

	const auth = {
		...config.auth,
		keys: makeCacheableSignalKeyStore(config.auth.keys, config.logger)
	}

	const baseGetMessage = config.getMessage ?? (async () => undefined)
	const baseCachedGroupMetadata = config.cachedGroupMetadata ?? (async () => undefined)

	return {
		...FAST_RESPONSE_DEFAULTS,
		...config,
		auth,
		msgRetryCounterCache: config.msgRetryCounterCache ?? caches.msgRetryCounterCache,
		userDevicesCache: config.userDevicesCache ?? caches.userDevicesCache,
		callOfferCache: config.callOfferCache ?? caches.callOfferCache,
		placeholderResendCache: config.placeholderResendCache ?? caches.placeholderResendCache,
		mediaCache: config.mediaCache ?? caches.mediaCache,
		getMessage: wrapGetMessageWithCache(baseGetMessage, getMessageCache),
		cachedGroupMetadata: wrapCachedGroupMetadata(baseCachedGroupMetadata, groupMetadataCache),
		transactionOpts: { ...FAST_RESPONSE_DEFAULTS.transactionOpts, ...config.transactionOpts }
	}
}

/** `makeWASocket` with {@link FAST_RESPONSE_DEFAULTS} + caches applied. */
export function makeFastWASocket(config: UserFacingSocketConfig): WASocket {
	return makeWASocket(applyFastResponseDefaults(config))
}
