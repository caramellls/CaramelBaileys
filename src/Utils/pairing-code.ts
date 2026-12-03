import { Boom } from '@hapi/boom'
import { randomBytes } from 'crypto'
import { bytesToCrockford } from './generics'

/** number of characters in a WhatsApp pairing code */
export const PAIRING_CODE_LENGTH = 8

/**
 * Crockford base32 alphabet used for pairing codes.
 * Matches {@link bytesToCrockford}: excludes `0`, `I`, `L`, `O` and `U` to avoid visual ambiguity.
 */
export const PAIRING_CODE_ALPHABET = '123456789ABCDEFGHJKMNPQRSTVWXYZ'

const isPairingCodeChar = (char: string): boolean => PAIRING_CODE_ALPHABET.includes(char)

/**
 * Normalise a phone number to the bare digits WhatsApp expects (no `+`, spaces, dashes, parentheses,
 * `00`/`tel:`/`whatsapp:` prefixes). Throws a {@link Boom} 400 on anything that isn't purely numeric.
 */
export function normalizePhoneNumber(input: string): string {
	let value = input.trim()

	value = value.replace(/^(tel|whatsapp|wa):/i, '')
	value = value.replace(/[\s()./-]/g, '')

	if (value.startsWith('+')) {
		value = value.slice(1)
	} else if (value.startsWith('00')) {
		value = value.slice(2)
	}

	if (!/^\d+$/.test(value)) {
		throw new Boom(`Invalid phone number "${input}". Provide digits only, e.g. 6281234567890`, { statusCode: 400 })
	}

	return value
}

/**
 * Normalise + validate a custom pairing code. Fixes the common "system code pairing invalid" failure:
 * trims, strips `-`/spaces, upper-cases, requires exactly {@link PAIRING_CODE_LENGTH} chars from
 * {@link PAIRING_CODE_ALPHABET}. Throws a {@link Boom} 400 instead of silently sending an invalid code.
 */
export function sanitizePairingCode(code: string): string {
	const cleaned = code
		.trim()
		.toUpperCase()
		.replace(/[\s-]/g, '')
		.replace(/[^A-Z0-9]/g, '')

	if (cleaned.length !== PAIRING_CODE_LENGTH) {
		throw new Boom(`Custom pairing code must be exactly ${PAIRING_CODE_LENGTH} characters`, { statusCode: 400 })
	}

	for (const char of cleaned) {
		if (!isPairingCodeChar(char)) {
			throw new Boom(`Invalid character "${char}" in pairing code. Allowed alphabet: ${PAIRING_CODE_ALPHABET}`, {
				statusCode: 400
			})
		}
	}

	return cleaned
}

/** Generate a fresh, valid 8-character pairing code. */
export function generatePairingCode(): string {
	return bytesToCrockford(randomBytes(5))
}

/** `true` if `code` (after normalisation) is a valid custom pairing code. */
export function isValidPairingCode(code: string): boolean {
	try {
		sanitizePairingCode(code)
		return true
	} catch {
		return false
	}
}
