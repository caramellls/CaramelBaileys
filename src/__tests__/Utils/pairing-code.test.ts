import { Boom } from '@hapi/boom'
import {
	generatePairingCode,
	isValidPairingCode,
	normalizePhoneNumber,
	PAIRING_CODE_ALPHABET,
	PAIRING_CODE_LENGTH,
	sanitizePairingCode
} from '../../Utils/pairing-code'

describe('pairing-code', () => {
	describe('normalizePhoneNumber', () => {
		it('strips +, spaces, dashes, parens and dots', () => {
			expect(normalizePhoneNumber('+62 812-3456-7890')).toBe('6281234567890')
			expect(normalizePhoneNumber('(628) 123.456.7890')).toBe('6281234567890')
		})

		it('strips tel:/whatsapp: prefixes and 00 international prefix', () => {
			expect(normalizePhoneNumber('tel:+6281234567890')).toBe('6281234567890')
			expect(normalizePhoneNumber('whatsapp:6281234567890')).toBe('6281234567890')
			expect(normalizePhoneNumber('006281234567890')).toBe('6281234567890')
		})

		it('throws Boom 400 on non-numeric input', () => {
			expect(() => normalizePhoneNumber('62abc')).toThrow(Boom)
			try {
				normalizePhoneNumber('')
			} catch (e) {
				expect((e as Boom).output.statusCode).toBe(400)
			}
		})
	})

	describe('sanitizePairingCode', () => {
		it('trims, strips dashes/spaces, upper-cases', () => {
			expect(sanitizePairingCode(' abcd-efgh ')).toBe('ABCDEFGH')
			expect(sanitizePairingCode('abcd efgh')).toBe('ABCDEFGH')
		})

		it('requires exactly 8 chars', () => {
			expect(() => sanitizePairingCode('ABC')).toThrow(Boom)
			expect(() => sanitizePairingCode('ABCDEFGHI')).toThrow(Boom)
		})

		it('rejects chars outside the pairing alphabet', () => {
			// 0, I, L, O, U are excluded
			for (const bad of ['ABCDEFG0', 'ABCDEFGI', 'ABCDEFGL', 'ABCDEFGO', 'ABCDEFGU']) {
				expect(() => sanitizePairingCode(bad)).toThrow(Boom)
			}
		})

		it('accepts valid codes from the alphabet', () => {
			expect(sanitizePairingCode('1234ABCD')).toBe('1234ABCD')
			expect(PAIRING_CODE_LENGTH).toBe(8)
		})
	})

	describe('generatePairingCode', () => {
		it('produces an 8-char Crockford code', () => {
			for (let i = 0; i < 50; i++) {
				const code = generatePairingCode()
				expect(code).toHaveLength(8)
				// Crockford output excludes 0, I, O, U
				for (const ch of code) {
					expect('0IOU').not.toContain(ch)
				}
			}
		})

		it('exposes the pairing alphabet', () => {
			expect(PAIRING_CODE_ALPHABET).toBe('123456789ABCDEFGHJKMNPQRSTVWXYZ')
		})
	})

	describe('isValidPairingCode', () => {
		it('is true for valid, false for invalid', () => {
			expect(isValidPairingCode('ABCDEFGH')).toBe(true)
			expect(isValidPairingCode('abcd-efgh')).toBe(true)
			expect(isValidPairingCode('ABCDEFG0')).toBe(false)
			expect(isValidPairingCode('short')).toBe(false)
		})
	})
})
