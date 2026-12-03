import type { proto } from '../../WAProto/index.js'
import type { WASocket } from '../index.js'
import type {
	AnyMessageContent,
	MiscMessageGenerationOptions,
	WALocationMessage,
	WAMediaUpload,
	WAMessage,
	WAMessageKey
} from '../Types/index.js'
import { normalizePhoneNumber } from '../Utils/pairing-code.js'

/** Media source. Strings are treated as `WAMediaUpload` URLs/paths: http(s), `data:`, or local file path. */
export type CaramelMediaSource = WAMediaUpload | string

export type CaramelSendOptions = MiscMessageGenerationOptions

export interface CaramelTextOptions extends CaramelSendOptions {
	mentions?: string[]
}

export interface CaramelDocumentOptions extends CaramelSendOptions {
	mimetype: string
	fileName?: string
	caption?: string
}

export interface CaramelAudioOptions extends CaramelSendOptions {
	/** voice note. default false */
	ptt?: boolean
	/** duration in seconds */
	seconds?: number
	mimetype?: string
}

export interface CaramelStickerOptions extends CaramelSendOptions {
	isAnimated?: boolean
	mimetype?: string
}

export interface CaramelPollOptions extends CaramelSendOptions {
	/** max selections per voter. default 1 */
	selectableCount?: number
	/** 32-byte message secret */
	messageSecret?: Uint8Array
}

export interface CaramelContact {
	name: string
	phoneNumber?: string
	organization?: string
	email?: string
	notes?: string
	/** raw vCard; overrides generated fields */
	vcard?: string
}

/** Convert a {@link CaramelMediaSource} to `WAMediaUpload`. Strings → `{ url }`. */
export function toWAMediaUpload(source: CaramelMediaSource): WAMediaUpload {
	if (typeof source === 'string') {
		return { url: source }
	}

	return source
}

/** Build a vCard 3.0 string; `waid` set to bare digits when `phoneNumber` provided. */
export function buildContactVCard(contact: CaramelContact): string {
	if (contact.vcard) {
		return contact.vcard
	}

	let digits: string | undefined
	if (contact.phoneNumber) {
		try {
			digits = normalizePhoneNumber(contact.phoneNumber)
		} catch {
			digits = contact.phoneNumber.replace(/\D/g, '')
		}
	}

	const lines = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${contact.name}`]
	if (contact.organization) {
		lines.push(`ORG:${contact.organization}`)
	}

	if (digits) {
		const formatted = `+${digits}`
		lines.push(`TEL;type=CELL;type=VOICE;waid=${digits}:${formatted}`)
	}

	if (contact.email) {
		lines.push(`EMAIL:${contact.email}`)
	}

	if (contact.notes) {
		lines.push(`NOTE:${contact.notes}`)
	}

	lines.push('END:VCARD')
	return lines.join('\n')
}

/**
 * Thin messaging wrapper over `sock.sendMessage` for the common CaramelBaileys
 * message types: text, document, audio (incl. voice note), sticker, location,
 * poll, contact card, reaction.
 */
export class CaramelMessenger {
	private readonly sock: Pick<WASocket, 'sendMessage'>

	constructor(sock: Pick<WASocket, 'sendMessage'>) {
		this.sock = sock
	}

	private send(jid: string, content: AnyMessageContent, options?: CaramelSendOptions): Promise<WAMessage | undefined> {
		return this.sock.sendMessage(jid, content, options ?? {})
	}

	/** Send a plain text message. */
	sendText(jid: string, text: string, options: CaramelTextOptions = {}): Promise<WAMessage | undefined> {
		const { mentions, ...rest } = options
		const content: AnyMessageContent = mentions ? { text, mentions } : { text }
		return this.send(jid, content, rest)
	}

	/** Send a document. `mimetype` is required; strings → `{ url }`. */
	sendDocument(
		jid: string,
		document: CaramelMediaSource,
		options: CaramelDocumentOptions
	): Promise<WAMessage | undefined> {
		const { mimetype, fileName, caption, ...rest } = options
		const content: AnyMessageContent = { document: toWAMediaUpload(document), mimetype, fileName, caption }
		return this.send(jid, content, rest)
	}

	/** Send audio; set `ptt` for a voice note. */
	sendAudio(jid: string, audio: CaramelMediaSource, options: CaramelAudioOptions = {}): Promise<WAMessage | undefined> {
		const { ptt, seconds, mimetype, ...rest } = options
		const content: AnyMessageContent = { audio: toWAMediaUpload(audio), ptt, seconds, mimetype }
		return this.send(jid, content, rest)
	}

	/** Send a sticker (webp). */
	sendSticker(
		jid: string,
		sticker: CaramelMediaSource,
		options: CaramelStickerOptions = {}
	): Promise<WAMessage | undefined> {
		const { isAnimated, mimetype, ...rest } = options
		const content: AnyMessageContent = { sticker: toWAMediaUpload(sticker), isAnimated, mimetype }
		return this.send(jid, content, rest)
	}

	/** Send a location. */
	sendLocation(
		jid: string,
		location: WALocationMessage,
		options: CaramelSendOptions = {}
	): Promise<WAMessage | undefined> {
		return this.send(jid, { location }, options)
	}

	/** Send a poll. */
	sendPoll(
		jid: string,
		name: string,
		values: string[],
		options: CaramelPollOptions = {}
	): Promise<WAMessage | undefined> {
		const { selectableCount, messageSecret, ...rest } = options
		const content: AnyMessageContent = { poll: { name, values, selectableCount, messageSecret } }
		return this.send(jid, content, rest)
	}

	/** Send a contact card (vCard). */
	sendContact(
		jid: string,
		contact: CaramelContact | CaramelContact[],
		options: CaramelSendOptions = {}
	): Promise<WAMessage | undefined> {
		const list = Array.isArray(contact) ? contact : [contact]
		const contacts: proto.Message.IContactMessage[] = list.map(c => ({
			displayName: c.name,
			vcard: buildContactVCard(c)
		}))
		const displayName = list.length === 1 ? list[0]?.name : `${list.length} contacts`
		return this.send(jid, { contacts: { displayName, contacts } }, options)
	}

	/** Send a reaction (`emoji`, or `''` to remove). `key` identifies the target message. */
	sendReaction(jid: string, key: WAMessageKey, emoji: string): Promise<WAMessage | undefined> {
		const react: proto.Message.IReactionMessage = { key, text: emoji }
		return this.send(jid, { react })
	}
}

/** Create a {@link CaramelMessenger}. */
export function createMessenger(sock: Pick<WASocket, 'sendMessage'>): CaramelMessenger {
	return new CaramelMessenger(sock)
}
