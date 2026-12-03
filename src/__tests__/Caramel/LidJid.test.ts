import { LidJidConverter } from '../../Caramel'
import type { WASocket } from '../../index'

const makeSock = (lidMapping: Partial<WASocket['signalRepository']['lidMapping']>): WASocket =>
	({ signalRepository: { lidMapping } }) as unknown as WASocket

describe('LidJidConverter', () => {
	it('delegates LID/PN lookups to lidMapping', async () => {
		const sock = makeSock({
			getLIDForPN: async () => '999@lid',
			getPNForLID: async () => '628@s.whatsapp.net',
			getLIDsForPNs: async () => [{ pn: '628@s.whatsapp.net', lid: '999@lid' }],
			getPNsForLIDs: async () => [{ pn: '628@s.whatsapp.net', lid: '999@lid' }],
			storeLIDPNMappings: async () => {}
		})
		const conv = new LidJidConverter(sock)
		expect(await conv.getLIDForPN('628@s.whatsapp.net')).toBe('999@lid')
		expect(await conv.getPNForLID('999@lid')).toBe('628@s.whatsapp.net')
		expect(await conv.getLIDsForPNs(['628@s.whatsapp.net'])).toEqual([{ pn: '628@s.whatsapp.net', lid: '999@lid' }])
	})

	it('resolveJidForms finds both forms', async () => {
		const sock = makeSock({ getPNForLID: async () => '628@s.whatsapp.net', getLIDForPN: async () => '999@lid' })
		const conv = new LidJidConverter(sock)
		expect(await conv.resolveJidForms('999@lid')).toEqual({ lid: '999@lid', pn: '628@s.whatsapp.net' })
		expect(await conv.resolveJidForms('628@s.whatsapp.net')).toEqual({ pn: '628@s.whatsapp.net', lid: '999@lid' })
	})

	it('isLidUser / isPnUser / normalize', () => {
		const conv = new LidJidConverter(makeSock({}))
		expect(conv.isLidUser('1@lid')).toBe(true)
		expect(conv.isPnUser('1@s.whatsapp.net')).toBe(true)
		expect(conv.isPnUser('1@lid')).toBe(false)
		expect(conv.normalize('1:5@s.whatsapp.net')).toBe('1@s.whatsapp.net')
	})
})
