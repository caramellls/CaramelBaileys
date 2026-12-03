import { EventEmitter } from 'node:events'
import type { WASocket } from '../index.js'
import type { LIDMappingStore } from '../Signal/lid-mapping.js'
import type { LIDMapping, WAMessage, WAMessageKey } from '../Types/index.js'
import type { BaileysEventMap } from '../Types/index.js'
import { isLidUser, isPnUser, jidNormalizedUser } from '../WABinary/index.js'

export { isLidUser, isPnUser, jidNormalizedUser }

export type { LIDMapping }

/** Name of the event emitted by {@link attachLidJidAutoConverter}. */
export const CARAMEL_LID_CONVERTED_EVENT = 'caramel.messages.lid-converted' as const

export interface LidConvertedMessage {
	/** original message, untouched */
	message: WAMessage
	/** original key */
	originalKey: WAMessageKey
	/** key with LID/PN alt fields filled in */
	key: WAMessageKey
	remoteJid?: string
	/** phone-number (`@s.whatsapp.net`) form, if known */
	remoteJidPn?: string
	/** LID (`@lid`) form, if known */
	remoteJidLid?: string
	participant?: string
	participantPn?: string
	participantLid?: string
}

export interface LidConvertedEvent {
	messages: LidConvertedMessage[]
	type: BaileysEventMap['messages.upsert']['type']
}

export interface AttachLidJidAutoConverterOptions {
	/** also emit `messages.upsert`-style passthrough. default false */
	emitOnSocket?: boolean
	/** convert participant LIDs too. default true */
	convertParticipant?: boolean
}

/**
 * Converts between WhatsApp LID (`@lid`) and phone-number (`@s.whatsapp.net`) JIDs.
 *
 * Uses the socket's `signalRepository.lidMapping` ({@link LIDMappingStore}):
 * `getLIDForPN`, `getLIDsForPNs`, `getPNForLID`, `getPNsForLIDs`, `storeLIDPNMappings`.
 */
export class LidJidConverter {
	private readonly sock: Pick<WASocket, 'signalRepository'>

	constructor(sock: Pick<WASocket, 'signalRepository'>) {
		this.sock = sock
	}

	private get store(): LIDMappingStore | undefined {
		return this.sock.signalRepository?.lidMapping
	}

	/** Strip device/agent and normalize `c.us`→`s.whatsapp.net`. */
	normalize(jid: string): string {
		return jidNormalizedUser(jid)
	}

	isLidUser(jid: string | undefined): boolean {
		return Boolean(isLidUser(jid))
	}

	isPnUser(jid: string | undefined): boolean {
		return Boolean(isPnUser(jid))
	}

	/** LID (`@lid`) for a phone-number JID, or `null`. */
	async getLIDForPN(pn: string): Promise<string | null> {
		return (await this.store?.getLIDForPN(pn)) ?? null
	}

	async getLIDsForPNs(pns: string[]): Promise<LIDMapping[] | null> {
		return (await this.store?.getLIDsForPNs(pns)) ?? null
	}

	/** Phone-number JID (`@s.whatsapp.net`) for a LID, or `null`. */
	async getPNForLID(lid: string): Promise<string | null> {
		return (await this.store?.getPNForLID(lid)) ?? null
	}

	async getPNsForLIDs(lids: string[]): Promise<LIDMapping[] | null> {
		return (await this.store?.getPNsForLIDs(lids)) ?? null
	}

	/** Persist LID↔PN pairs. */
	async storeLIDPNMappings(pairs: LIDMapping[]): Promise<void> {
		await this.store?.storeLIDPNMappings(pairs)
	}

	/** Resolve both LID + PN forms for `jid`, preferring `alt` when provided. */
	async resolveJidForms(jid?: string, alt?: string): Promise<{ lid?: string; pn?: string }> {
		const candidate = jid ?? alt
		if (!candidate) {
			return {}
		}

		const normalized = jidNormalizedUser(candidate)
		const altNormalized = alt ? jidNormalizedUser(alt) : undefined

		if (isLidUser(normalized)) {
			let pn = await this.getPNForLID(normalized).catch(() => null)
			if (!pn && altNormalized && isPnUser(altNormalized)) {
				pn = altNormalized
			}

			return { lid: normalized, pn: pn ?? undefined }
		}

		if (isPnUser(normalized)) {
			let lid = await this.getLIDForPN(normalized).catch(() => null)
			if (!lid && altNormalized && isLidUser(altNormalized)) {
				lid = altNormalized
			}

			return { pn: normalized, lid: lid ?? undefined }
		}

		// Unknown server (group, broadcast, ...): just pass through alt if it's a user JID.
		if (altNormalized && (isLidUser(altNormalized) || isPnUser(altNormalized))) {
			return isLidUser(altNormalized) ? { lid: altNormalized } : { pn: altNormalized }
		}

		return {}
	}
}

/** The "other" JID form for `jid` given resolved `{lid, pn}`. */
const otherForm = (jid: string | undefined, forms: { lid?: string; pn?: string }): string | undefined => {
	if (!jid) {
		return forms.pn ?? forms.lid
	}

	if (isLidUser(jid)) {
		return forms.pn ?? undefined
	}

	if (isPnUser(jid)) {
		return forms.lid ?? undefined
	}

	return undefined
}

const convertMessage = async (
	converter: LidJidConverter,
	message: WAMessage,
	convertParticipant: boolean
): Promise<LidConvertedMessage> => {
	const originalKey = { ...message.key }
	const key: WAMessageKey = { ...message.key }

	const remoteJid = message.key.remoteJid ?? undefined
	const remote = await converter.resolveJidForms(remoteJid, message.key.remoteJidAlt ?? undefined)
	key.remoteJidAlt = key.remoteJidAlt ?? otherForm(remoteJid, remote) ?? key.remoteJidAlt

	let participantPn: string | undefined
	let participantLid: string | undefined
	if (convertParticipant && (message.key.participant || message.key.participantAlt)) {
		const participant = message.key.participant ?? undefined
		const p = await converter.resolveJidForms(participant, message.key.participantAlt ?? undefined)
		participantPn = p.pn
		participantLid = p.lid
		key.participantAlt = key.participantAlt ?? otherForm(participant, p) ?? key.participantAlt
	}

	return {
		message,
		originalKey,
		key,
		remoteJid: key.remoteJid ?? undefined,
		remoteJidPn: remote.pn,
		remoteJidLid: remote.lid,
		participant: key.participant ?? undefined,
		participantPn,
		participantLid
	}
}

/**
 * Listen to `messages.upsert` and re-emit `caramel.messages.lid-converted`
 * with LID↔PN forms resolved on each message key.
 *
 * Returns `{ converter, emitter, detach }`. The event is emitted on the
 * returned `emitter`; with `emitOnSocket`, also (via cast) on `sock.ev`.
 */
export function attachLidJidAutoConverter(
	sock: WASocket,
	options: AttachLidJidAutoConverterOptions = {}
): { converter: LidJidConverter; emitter: EventEmitter; detach: () => void } {
	const converter = new LidJidConverter(sock)
	const emitter = new EventEmitter()
	const convertParticipant = options.convertParticipant ?? true

	const onUpsert = async (payload: BaileysEventMap['messages.upsert']): Promise<void> => {
		try {
			const messages = await Promise.all(payload.messages.map(m => convertMessage(converter, m, convertParticipant)))
			const event: LidConvertedEvent = { messages, type: payload.type }
			emitter.emit(CARAMEL_LID_CONVERTED_EVENT, event)
			if (options.emitOnSocket) {
				;(sock.ev as unknown as { emit(event: string, arg: unknown): boolean }).emit(CARAMEL_LID_CONVERTED_EVENT, event)
			}
		} catch {
			// never let conversion errors break event flow
		}
	}

	sock.ev.on('messages.upsert', onUpsert)

	return {
		converter,
		emitter,
		detach: () => sock.ev.off('messages.upsert', onUpsert)
	}
}
