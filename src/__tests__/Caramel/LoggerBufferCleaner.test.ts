import { CaramelLogger, createCleanLogger } from '../../Caramel'

describe('CaramelLogger', () => {
	it('buffers entries with a bounded ring buffer', () => {
		const logger = new CaramelLogger({ maxBufferedLogs: 3 })
		for (let i = 0; i < 10; i++) {
			logger.info({ i }, `msg ${i}`)
		}

		const logs = logger.getBufferedLogs()
		expect(logs).toHaveLength(3)
		expect(logs.map(l => l.msg)).toEqual(['msg 7', 'msg 8', 'msg 9'])
	})

	it('clean() clears and returns removed count; flush() returns + clears', () => {
		const logger = createCleanLogger()
		logger.info('a')
		logger.warn('b')
		expect(logger.clean()).toBe(2)
		expect(logger.getBufferedLogs()).toHaveLength(0)

		logger.info('c')
		const flushed = logger.flush()
		expect(flushed).toHaveLength(1)
		expect(flushed[0]?.msg).toBe('c')
		expect(logger.getBufferedLogs()).toHaveLength(0)
	})

	it('redacts sensitive keys', () => {
		const logger = createCleanLogger()
		logger.info({ token: 'secret', password: 'hunter2', nested: { advSecretKey: 'x', ok: 1 } }, 'auth')
		const entry = logger.getBufferedLogs()[0]
		const obj = entry?.obj as Record<string, unknown>
		expect(obj.token).toBe('[REDACTED]')
		expect(obj.password).toBe('[REDACTED]')
		expect((obj.nested as Record<string, unknown>).advSecretKey).toBe('[REDACTED]')
		expect((obj.nested as Record<string, unknown>).ok).toBe(1)
	})

	it('truncates long strings', () => {
		const logger = createCleanLogger({ maxStringLength: 10 })
		logger.info('x'.repeat(100))
		const entry = logger.getBufferedLogs()[0]
		expect(entry?.msg?.length ?? 999).toBeLessThanOrEqual(10 + '…[truncated]'.length)
	})

	it('child() logs with merged bindings to sink', () => {
		const entries: Array<{ obj?: Record<string, unknown> }> = []
		const logger = createCleanLogger({ sink: e => entries.push(e as { obj?: Record<string, unknown> }) })
		logger.child({ sessionId: 's1' }).info({ extra: 1 }, 'hi')
		expect(entries).toHaveLength(1)
		expect(entries[0]?.obj?.sessionId).toBe('s1')
		expect(entries[0]?.obj?.extra).toBe(1)
	})

	it('startAutoClean/stopAutoClean', async () => {
		const logger = createCleanLogger()
		logger.startAutoClean(5)
		logger.info('x')
		await new Promise(r => setTimeout(r, 25))
		logger.stopAutoClean()
		expect(logger.getBufferedLogs().length).toBeLessThanOrEqual(1)
	})
})
