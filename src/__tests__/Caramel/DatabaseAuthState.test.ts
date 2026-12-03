import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createJsonFileStorage, createMemoryStorage, useDatabaseAuthState } from '../../Caramel'

describe('useDatabaseAuthState', () => {
	it('initialises creds and persists them on saveCreds', async () => {
		const store = createMemoryStorage()
		const { state, saveCreds } = await useDatabaseAuthState(store)

		expect(state.creds.registered).toBe(false)
		expect(state.creds.noiseKey).toBeDefined()
		expect(state.creds.signedIdentityKey).toBeDefined()

		state.creds.registered = true
		await saveCreds()

		const second = await useDatabaseAuthState(store)
		expect(second.state.creds.registered).toBe(true)
	})

	it('round-trips signal keys with BufferJSON', async () => {
		const store = createMemoryStorage()
		const { state } = await useDatabaseAuthState(store)

		await state.keys.set({ session: { '1@s.whatsapp.net': new Uint8Array(Buffer.from('hello')) } })
		const got = await state.keys.get('session', ['1@s.whatsapp.net'])
		expect(got['1@s.whatsapp.net']).toBeDefined()
		expect(Buffer.from(got['1@s.whatsapp.net'] ?? []).toString()).toBe('hello')
	})

	it('createJsonFileStorage persists to disk atomically', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'caramel-'))
		try {
			const file = join(dir, 'auth.json')
			const store = createJsonFileStorage(file)
			await store.set('k', 'v')
			expect(await store.get('k')).toBe('v')
			await store.delete('k')
			expect(await store.get('k')).toBeUndefined()

			// reload from disk
			await store.set('a', '1')
			const reloaded = createJsonFileStorage(file)
			expect(await reloaded.get('a')).toBe('1')
		} finally {
			await rm(dir, { recursive: true, force: true })
		}
	})
})
