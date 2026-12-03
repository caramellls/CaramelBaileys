import { buildContactVCard, CaramelMessenger, toWAMediaUpload } from '../../Caramel'
import type { WAMessage } from '../../Types'

describe('CaramelMessenger', () => {
	it('toWAMediaUpload wraps strings as { url }', () => {
		expect(toWAMediaUpload('https://x/y.jpg')).toEqual({ url: 'https://x/y.jpg' })
		expect(toWAMediaUpload('/tmp/file.png')).toEqual({ url: '/tmp/file.png' })
		expect(toWAMediaUpload(Buffer.from('a'))).toEqual(Buffer.from('a'))
		const buf = { url: 'http://x' }
		expect(toWAMediaUpload(buf)).toBe(buf)
	})

	it('buildContactVCard generates vCard 3.0 with waid', () => {
		const v = buildContactVCard({ name: 'Budi', phoneNumber: '+62 812-3456-7890' })
		expect(v).toContain('BEGIN:VCARD')
		expect(v).toContain('VERSION:3.0')
		expect(v).toContain('FN:Budi')
		expect(v).toContain('waid=6281234567890')
		expect(v).toContain('END:VCARD')
	})

	it('sendText calls sock.sendMessage with { text }', async () => {
		const calls: Array<{ jid: string; content: unknown; options: unknown }> = []
		const sock = {
			sendMessage: async (jid: string, content: unknown, options: unknown) => {
				calls.push({ jid, content, options })
				return undefined as unknown as WAMessage
			}
		}
		const messenger = new CaramelMessenger(sock)
		await messenger.sendText('123@s.whatsapp.net', 'halo', { quoted: undefined })
		expect(calls[0]?.jid).toBe('123@s.whatsapp.net')
		expect(calls[0]?.content).toEqual({ text: 'halo' })
	})

	it('sendPoll builds a poll message', async () => {
		const calls: Array<{ content: unknown }> = []
		const sock = {
			sendMessage: async (_j: string, content: unknown) => {
				calls.push({ content })
				return undefined as unknown as WAMessage
			}
		}
		const messenger = new CaramelMessenger(sock)
		await messenger.sendPoll('1@s.whatsapp.net', 'Pilih', ['a', 'b'], { selectableCount: 1 })
		expect(calls[0]?.content).toEqual({
			poll: { name: 'Pilih', values: ['a', 'b'], selectableCount: 1, messageSecret: undefined }
		})
	})

	it('sendReaction builds a react message', async () => {
		const calls: Array<{ content: unknown }> = []
		const sock = {
			sendMessage: async (_j: string, content: unknown) => {
				calls.push({ content })
				return undefined as unknown as WAMessage
			}
		}
		const messenger = new CaramelMessenger(sock)
		const key = { remoteJid: '1@s.whatsapp.net', id: 'X', fromMe: false }
		await messenger.sendReaction('1@s.whatsapp.net', key, '👍')
		expect(calls[0]?.content).toEqual({ react: { key, text: '👍' } })
	})
})
