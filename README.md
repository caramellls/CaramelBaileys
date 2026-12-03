# CaramelBaileys — Dokumentasi Lengkap

> Fork [Baileys](https://github.com/WhiskeySockets/Baileys) v7 (`baileys`) dengan nama paket **`caramel-baileys`** v1.0.0.
> CaramelBaileys adalah library WebSocket TypeScript untuk protokol WhatsApp Web — tanpa browser, tanpa Selenium.
> Semua fitur upstream Baileys tetap ada; CaramelBaileys menambahkan lapisan **Auth & Session**, **Performa**, dan **Messaging** di `src/Caramel/*`, serta menambal `requestPairingCode`.

Dokumentasi ini ditulis dalam **Bahasa Indonesia**. Semua contoh dalam **JavaScript** (ESM + CJS). Paket hasil build berada di `lib/` (`main: lib/index.js`, `type: module`).

---

## Daftar Isi

1. [Persyaratan](#1-persyaratan)
2. [Instalasi](#2-instalasi)
3. [Memulai Cepat (ESM & CJS)](#3-memulai-cepat-esm--cjs)
4. [CaramelBaileys vs Baileys upstream](#4-caramelbaileys-vs-baileys-upstream)
5. [Auth & Session](#5-auth--session)
   - [Multi-Session](#51-multi-session)
   - [Database Auth State](#52-database-auth-state)
   - [Auto-Reconnect](#53-auto-reconnect)
   - [Custom Pairing Code & Fix "system code pairing invalid"](#54-custom-pairing-code--fix-system-code-pairing-invalid)
6. [Performa](#6-performa)
   - [LID ↔ JID Auto-Converter](#61-lid--jid-auto-converter)
   - [Logger Buffer Cleaner](#62-logger-buffer-cleaner)
   - [Faster Response](#63-faster-response)
7. [Messaging](#7-messaging)
   - [CaramelMessenger](#71-caramelmessenger)
   - [Text](#72-text)
   - [Document](#73-document)
   - [Audio (termasuk voice note)](#74-audio-termasuk-voice-note)
   - [Sticker](#75-sticker)
   - [Location](#76-location)
   - [Polling (Poll)](#77-polling-poll)
   - [Contact Card (vCard)](#78-contact-card-vcard)
   - [Reaction](#79-reaction)
8. [Contoh Bot Lengkap](#8-contoh-bot-lengkap)
9. [Referensi API](#9-referensi-api)
10. [Penyimpanan Sesi & Keamanan](#10-penyimpanan-sesi--keamanan)
11. [Troubleshooting](#11-troubleshooting)
12. [Lisensi & Atribusi](#12-lisensi--atribusi)

---

## 1. Persyaratan

- **Node.js ≥ 20** (Node ≥ 22 direkomendasikan; `engines.node = ">=20.0.0"`).
- **Yarn 4** via Corepack untuk pengembangan (`corepack enable`), atau `npm`.
- `package.json` hulu punya `packageManager: "yarn@4.9.2"`; resolusi keamanan (`resolutions`) **jangan** dihapus.

---

## 2. Instalasi

**Paket npm public `caramel-baileys`** (sudah publish; tidak perlu clone sumber):

```bash
# npm
npm install caramel-baileys

# yarn
yarn add caramel-baileys

# pnpm
pnpm add caramel-baileys
```

**Contoh `package.json` project kamu** (konsumen; **mode produksi** — **tidak ada file/path `test`**, `src/__tests__`, `jest`, `WAProto` sumber, `node_modules`; `caramel-baileys` sudah di-`npm install`; `caramel-baileys` ship `lib` + `WAProto`):

```json
{
  "name": "my-bot",
  "version": "1.0.0",
  "type": "module",
  "private": true,
  "scripts": {
    "start": "node index.js"
  },
  "dependencies": {
    "caramel-baileys": "^1.0.0"
  }
}
```

```js
// index.js (ESM, karena "type":"module")
import { makeWASocket, makeFastWASocket, useDatabaseAuthState, CaramelMessenger, MultiSessionManager } from 'caramel-baileys'

// atau CJS (Node >= 22, "type":"commonjs"):
// const { makeWASocket } = require('caramel-baileys')
// atau: const { makeWASocket } = await import('caramel-baileys')
```

- **Jangan** tambahkan `jest`, `src/__tests__`, `testMatch '**/*.test.ts'`, `yarn test`, `test:e2e`, path `TestData`, `src`, `lib` sumber, `WAProto` sumber, `node_modules`, `baileys_auth_info`, `.env`, `NPM_TOKEN` di project produksi kamu. 
- `scripts.test` / `test:e2e` di `package.json` **`caramel-baileys`** hanya untuk **development repo hulu** (`yarn test`, `yarn test:e2e`), **tidak** dijalankan otomatis oleh konsumen npm; `jest` `devDependency`, `tsconfig.build` exclude `src/__tests__`, `npm pack` tidak memuat `src/__tests__`. 

**Dari sumber (fork ini, development):**

```bash
corepack enable
yarn install
yarn build      # tsc -P tsconfig.build.json && tsc-esm-fix ...  -> lib/
# development only: yarn lint && yarn test   (tidak dipakai proyek produksi konsumen)
```

CaramelBaileys **ESM** (`"type": "module"`). Untuk proyek CJS, gunakan Node ≥ 22 (`require` ESM) atau `await import(...)`.

---

## 3. Memulai Cepat (ESM & CJS)

### ESM (`"type": "module"`, `.mjs`, atau `.js` di proyek ESM)

```js
import { makeWASocket, useMultiFileAuthState, DisconnectReason } from 'caramel-baileys'
import pino from 'pino'

const { state, saveCreds } = await useMultiFileAuthState('./auth_info')

const sock = makeWASocket({
	auth: state,
	logger: pino({ level: 'silent' })
})

sock.ev.on('creds.update', saveCreds)

sock.ev.on('connection.update', async update => {
	const { connection, lastDisconnect } = update
	if (connection === 'close') {
		const statusCode = lastDisconnect?.error?.output?.statusCode
		const shouldReconnect = statusCode !== DisconnectReason.loggedOut
		if (shouldReconnect) {
			// buat ulang socket (lihat createAutoReconnectSocket di §5.3)
			console.log('koneksi putus, reconnect...', statusCode)
		} else {
			console.log('logged out')
		}
	} else if (connection === 'open') {
		console.log('terhubung ke WhatsApp')
	}
})

sock.ev.on('messages.upsert', async ({ messages, type }) => {
	if (type !== 'notify') return
	for (const m of messages) {
		const jid = m.key.remoteJid
		const text = m.message?.conversation ?? m.message?.extendedTextMessage?.text
		if (!m.key.fromMe && jid && text) {
			await sock.sendMessage(jid, { text: `Echo: ${text}` })
		}
	}
})

// Pairing code (jika belum terdaftar):
if (!sock.authState.creds.registered) {
	const code = await sock.requestPairingCode('6281234567890') // nomor internasional tanpa '+'
	console.log('Pairing code:', code) // masukkan di WhatsApp > Perangkat tertaut > Tautkan dengan nomor telepon
}
```

### CJS (`.cjs`, atau `.js` di proyek CJS; butuh Node ≥ 22 untuk `require` ESM)

```js
const { makeWASocket, useMultiFileAuthState, DisconnectReason } = require('caramel-baileys')
const pino = require('pino')

async function main() {
	const { state, saveCreds } = await useMultiFileAuthState('./auth_info')
	const sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }) })
	sock.ev.on('creds.update', saveCreds)
	sock.ev.on('connection.update', u => console.log(u.connection))
	sock.ev.on('messages.upsert', async ({ messages }) => {
		const m = messages[0]
		if (m && !m.key.fromMe && m.key.remoteJid) {
			await sock.sendMessage(m.key.remoteJid, { text: 'halo dari CJS' })
		}
	})
}

main().catch(console.error)
```

> **Tidak pakai CJS `require` di Node 20?** Bungkus dengan dynamic import:
>
> ```js
> async function main() {
> 	const { makeWASocket } = await import('caramel-baileys')
> 	// ...
> }
> ```

---

## 4. CaramelBaileys vs Baileys upstream

| Area          | Baileys upstream                                                                         | CaramelBaileys                                                                                                                                                                                                                                |
| ------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nama paket    | `baileys` `7.0.0`                                                                        | `caramel-baileys` `1.0.0`                                                                                                                                                                                                                     |
| Auth DB       | `useMultiFileAuthState`, `useSingleFileAuthState`, harus tulis sendiri                   | + `useDatabaseAuthState`, `CaramelStorageAdapter`, `createMemoryStorage`, `createJsonFileStorage`                                                                                                                                             |
| Multi-session | manual                                                                                   | + `MultiSessionManager`                                                                                                                                                                                                                       |
| Reconnect     | manual `connection.update`                                                               | + `createAutoReconnectSocket` (backoff + jitter + `maxRetries` + `shouldReconnect` + `stop`)                                                                                                                                                  |
| Pairing code  | `requestPairingCode`, cek `length===8` saja                                              | + `requestCustomPairingCode`, `normalizePhoneNumber`, `sanitizePairingCode`, `generatePairingCode`, `isValidPairingCode`, `PAIRING_CODE_*`; `requestPairingCode` ditambal (normalisasi nomor + validasi custom + `Boom` 400 + `creds.update`) |
| LID↔JID      | `signalRepository.lidMapping`, `isLidUser`, `isPnUser`, `remoteJidAlt`, `participantAlt` | + `LidJidConverter`, `attachLidJidAutoConverter`, event `caramel.messages.lid-converted`                                                                                                                                                      |
| Logger        | `ILogger` pino                                                                           | + `CaramelLogger`, `createCleanLogger` (ring buffer + redact + truncate + `clean/clear/flush/getBufferedLogs/startAutoClean/stopAutoClean`)                                                                                                   |
| Performa      | cache manual                                                                             | + `makeFastWASocket`, `FAST_RESPONSE_DEFAULTS`, `applyFastResponseDefaults`, `createFastCaches`, `makeCacheableSignalKeyStore`, `wrapGetMessageWithCache`, `wrapCachedGroupMetadata`                                                          |
| Messaging     | `sock.sendMessage`                                                                       | + `CaramelMessenger`, `createMessenger` (text/document/audio/sticker/location/poll/contact/reaction)                                                                                                                                          |

Semua ekspor upstream Baileys tetap diekspor ulang dari `caramel-baileys`. `src/index.ts` menambah `export * from './Caramel/index.js'`, dan `src/Utils/index.ts` menambah `export * from './pairing-code'`.

---

## 5. Auth & Session

### 5.1 Multi-Session

`MultiSessionManager` menjalankan banyak sesi independen dalam satu proses. Tiap sesi punya `sessionId`, auth state sendiri (via `authProvider`), persistensi `creds.update` → `saveCreds`, dan auto-reconnect opsional. `MultiSessionManager` adalah `EventEmitter`.

```js
import { MultiSessionManager, useDatabaseAuthState, createJsonFileStorage } from 'caramel-baileys'

const manager = new MultiSessionManager({
	// authProvider wajib: beri auth state per sessionId
	authProvider: async sessionId => {
		const storage = createJsonFileStorage(`./sessions/${sessionId}.json`)
		const { state, saveCreds } = await useDatabaseAuthState(storage, { keyPrefix: `${sessionId}:` })
		return { state, saveCreds }
	},
	socketConfig: {
		/* Partial<SocketConfig> digabung ke tiap sesi */
	},
	autoReconnect: true, // default false
	reconnectDelayMs: 1000 // default 1000
})

// event emitter
manager.on('session.created', ({ sessionId }) => console.log('created', sessionId))
manager.on('session.destroyed', ({ sessionId }) => console.log('destroyed', sessionId))
manager.on('session.connection', ({ sessionId, connection }) => console.log(sessionId, connection))
manager.on('session.error', ({ sessionId, error }) => console.error(sessionId, error))
manager.on('creds.update', ({ sessionId }) => {})
manager.on('message', ({ sessionId, messages, type }) => {})

// buat sesi
const sockA = await manager.createSession('session-a')
const sockB = await manager.createSession('session-b', {
	/* config per-sesi */
})

// pairing per sesi (lihat §5.4)
if (!sockA.authState.creds.registered) {
	await sockA.requestPairingCode('628111111111')
}

// ambil sesi
manager.getSession('session-a') // WASocket | undefined
manager.listSessions() // ['session-a','session-b']
manager.listSessionInfo() // [{ sessionId, connected, registered }]

// kirim pesan lewat sesi
await manager.sendMessage('session-a', '628999999999@s.whatsapp.net', { text: 'halo dari session-a' })

// hancurkan
await manager.destroySession('session-a')
await manager.destroyAll()
```

- `createSession(sessionId, config?)` — `Boom` 409 jika `sessionId` sudah ada.
- `sendMessage(sessionId, jid, content, options?)` — `Boom` 404 jika sesi tidak ada.
- Auto-reconnect berhenti pada disconnect non-reconnectable (`loggedOut`, `connectionReplaced`, `forbidden`, `multideviceMismatch`).

**Custom socket factory** (mis. pakai `makeFastWASocket`):

```js
const manager = new MultiSessionManager({
	authProvider,
	socketFactory: config => makeFastWASocket(config)
})
```

### 5.2 Database Auth State

`useDatabaseAuthState(store, options?)` menyimpan kredensial + signal keys di **penyimpanan apa pun**. Mengikuti `useMultiFileAuthState`, serialisasi `BufferJSON`, `proto.Message.AppStateSyncKeyData.fromObject`, `initAuthCreds`, `app-state-sync-key`, `lid-mapping`, `session`, `sender-key`, `pre-key`, `app-state-sync-version`, `identity-key`, `tctoken`, `sender-key-memory`, `device-list`, dll.

**Kontrak `CaramelStorageAdapter`:**

```js
{
  get(key) => Promise<string|null|undefined>,   // nilai string (sudah JSON+BufferJSON-encoded)
  set(key, value) => Promise<void>,
  delete(key) => Promise<void>,
  clear() => Promise<void>                       // opsional
}
```

**Return:** `{ state, saveCreds, clear }`. `state` cocok untuk `makeWASocket({ auth: state })`. Panggil `saveCreds` pada `creds.update`.

**Key layout** (dengan `keyPrefix`, default `caramel:`):

- kredensial: `${keyPrefix}creds` (atau `credsKey`)
- signal keys: `${keyPrefix}key:${type}:${id}`

#### `createMemoryStorage()`

```js
import { createMemoryStorage, useDatabaseAuthState, makeWASocket } from 'caramel-baileys'

const { state, saveCreds } = await useDatabaseAuthState(createMemoryStorage())
const sock = makeWASocket({ auth: state })
sock.ev.on('creds.update', saveCreds)
```

#### `createJsonFileStorage(filePath)`

Satu file JSON `{ key: value }`, tulis atomik (temp + rename), mutex.

```js
import { createJsonFileStorage, useDatabaseAuthState } from 'caramel-baileys'

const storage = createJsonFileStorage('./sessions/s1/auth.json')
const { state, saveCreds } = await useDatabaseAuthState(storage, { keyPrefix: 's1:' })
```

#### Adapter SQL / Redis / SQLite kustom

```js
// contoh better-sqlite3 (CJS project; sesuaikan import)
const Database = require('better-sqlite3')
const { useDatabaseAuthState, makeWASocket } = require('caramel-baileys')

function createSqliteStorage(dbPath) {
	const db = new Database(dbPath)
	db.exec(`CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)`)
	const getStmt = db.prepare(`SELECT value FROM kv WHERE key = ?`)
	const setStmt = db.prepare(
		`INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`
	)
	const delStmt = db.prepare(`DELETE FROM kv WHERE key = ?`)

	return {
		get: key => getStmt.get(key)?.value ?? null,
		set: (key, value) => {
			setStmt.run(key, value)
		},
		delete: key => {
			delStmt.run(key)
		},
		clear: () => {
			db.exec(`DELETE FROM kv`)
		}
	}
}

const { state, saveCreds } = await useDatabaseAuthState(createSqliteStorage('./auth.db'), { keyPrefix: 'wa:s1:' })
const sock = makeWASocket({ auth: state })
sock.ev.on('creds.update', saveCreds)
```

```js
// contoh Redis (ioredis)
function createRedisStorage(redis, namespace = 'wa') {
	return {
		get: async key => redis.get(`${namespace}:${key}`),
		set: async (key, value) => {
			await redis.set(`${namespace}:${key}`, value)
		},
		delete: async key => {
			await redis.del(`${namespace}:${key}`)
		},
		clear: async () => {
			/* hapus prefix; implementasi tergantung server */
		}
	}
}
```

**Catatan:** `useDatabaseAuthState` membungkus `auth.keys` polos; `makeWASocket` menambah `addTransactionCapability`. Untuk performa, bungkus `makeCacheableSignalKeyStore` (lihat §6.3) atau pakai `makeFastWASocket`.

### 5.3 Auto-Reconnect

`createAutoReconnectSocket(factory, options?)`. `factory` membuat socket baru (harus reuse auth state yang sama).

```js
import { createAutoReconnectSocket, DisconnectReason, useMultiFileAuthState } from 'caramel-baileys'

const { state, saveCreds } = await useMultiFileAuthState('./auth_info')

const controller = createAutoReconnectSocket(
	async () => {
		const sock = makeWASocket({ auth: state }) // `makeFastWASocket` juga boleh
		sock.ev.on('creds.update', saveCreds)
		return sock
	},
	{
		initialDelayMs: 1000, // default 1000
		maxDelayMs: 30_000, // default 30000
		factor: 2, // backoff eksponensial, default 2
		jitter: 0.2, // 0..1, default 0.2
		maxRetries: Infinity, // default Infinity
		// shouldReconnect: (error, attempt) => true,   // override; default stop on non-reconnectable
		nonReconnectableReasons: [
			DisconnectReason.loggedOut,
			DisconnectReason.connectionReplaced,
			DisconnectReason.forbidden,
			DisconnectReason.multideviceMismatch
		],
		onReconnect: (attempt, delayMs) => console.log('reconnect', attempt, 'in', delayMs, 'ms'),
		onMaxRetries: attempts => console.log('max retries', attempts),
		onSocket: sock => {
			/* pasang listener di sock.ev */
		},
		onError: err => console.error(err),
		onStopped: () => console.log('stopped')
	}
)

// pakai socket saat ini
const sock = await controller.waitForConnection(30_000)
await sock.sendMessage('628999999999@s.whatsapp.net', { text: 'halo' })

controller.getSocket() // WASocket | undefined
controller.retryCount() // percobaan reconnect berturut-turut
controller.isStopped()
await controller.stop() // hentikan reconnect + tutup socket
```

**Aturan:**

- Reconnect pada `connection === 'close'`.
- Backoff `min(maxDelayMs, initialDelayMs * factor^(attempt-1))` + jitter; reset `retryCount` saat `connection === 'open'`.
- **Berhenti** (tidak reconnect) pada `loggedOut`, `connectionReplaced`, `forbidden`, `multideviceMismatch` (`NON_RECONNECTABLE_DISCONNECT_REASONS`).
- **Reconnect segera** (delay 0) pada `restartRequired`.
- `getDisconnectStatusCode(error)` mengambil `Boom.output.statusCode`.
- `shouldReconnect(error, attempt)` override.

`DisconnectReason`: `connectionClosed=428`, `connectionLost=408`, `timedOut=408`, `connectionReplaced=440`, `loggedOut=401`, `badSession=500`, `restartRequired=515`, `multideviceMismatch=411`, `forbidden=403`, `unavailableService=503`.

### 5.4 Custom Pairing Code & Fix "system code pairing invalid"

#### Util pasangan kode

```js
import {
	PAIRING_CODE_LENGTH, // 8
	PAIRING_CODE_ALPHABET, // '123456789ABCDEFGHJKMNPQRSTVWXYZ' (tanpa 0, I, L, O, U)
	normalizePhoneNumber, // '+62 812-3456-7890' -> '6281234567890'; strip tel:/whatsapp:/00; Boom 400 jika bukan digit
	sanitizePairingCode, // trim, strip '-'/spasi, UPPERCASE, panjang tepat 8, alfabet valid; Boom 400
	generatePairingCode, // 8-char Crockford (bytesToCrockford(randomBytes(5)))
	isValidPairingCode // boolean
} from 'caramel-baileys'
```

#### Patch `sock.requestPairingCode`

`requestPairingCode(phoneNumber, customPairingCode?)` (`src/Socket/socket.ts`) kini:

- `normalizePhoneNumber(phoneNumber)` → digit internasional murni; `jidEncode(digits, 's.whatsapp.net')`.
- `customPairingCode` (jika diberikan): `sanitizePairingCode` — trim, hapus `-`/spasi, uppercase, **tepat 8 karakter**, **karakter dari `PAIRING_CODE_ALPHABET`**; kalau invalid → `Boom` **400** (bukan `Error`, bukan kirim kode rusak → ini fix **"system code pairing invalid"**).
- tanpa custom: `generatePairingCode()`.
- menyimpan `creds.pairingCode`, `creds.me`, `ev.emit('creds.update', creds)`.

```js
const sock = makeWASocket({ auth: state })

// tunggu socket siap lalu minta kode
const code = await sock.requestPairingCode('6281234567890', 'MYCODE12') // custom 8-char; dipersanitasi -> 'MYCODE12'
console.log(code)

// contoh custom dengan dash/spasi/lowercase juga diterima:
await sock.requestPairingCode('+62 812-3456-7890', 'mycode-12') // -> 'MYCODE12'

// invalid custom -> Boom 400:
try {
	await sock.requestPairingCode('6281234567890', 'INVALID0') // '0' tidak di alfabet
} catch (e) {
	console.log(e.output.statusCode) // 400
}
```

#### `requestCustomPairingCode` (Caramel)

Wrapper: tunggu socket siap (`ws.isOpen`, timeout `readyTimeoutMs`), validasi custom di muka, **retry** transient `maxRetries`, `retryDelayMs`, `Boom` 400 tidak di-retry.

```js
import { requestCustomPairingCode } from 'caramel-baileys'

const sock = makeWASocket({ auth: state })

const code = await requestCustomPairingCode(
	sock,
	'6281234567890',
	'MYCODE12', // opsional
	{ readyTimeoutMs: 20_000, maxRetries: 3, retryDelayMs: 1_000 }
)

console.log(code) // kode 8-char; masukkan di WhatsApp
```

- `waitForSocketReady(sock, timeoutMs)` — resolve saat `ws.isOpen`, re-check pada `connection.update`, `Boom` 408 timeout. Juga diekspor.
- **Jangan** panggil `requestPairingCode` sebelum socket `ws` terbuka; pakai `requestCustomPairingCode` atau tunggu event `connection.update`.
- Selalu persist `creds` pada `creds.update` (`saveCreds`).
- Nomor telepon = **internasional digit tanpa `+`** (mis. `6281234567890`).

---

## 6. Performa

### 6.1 LID ↔ JID Auto-Converter

WhatsApp sekarang bisa memakai **LID** (`@lid`) bersama **PN**/phone-number (`@s.whatsapp.net`). Baileys menyediakan `signalRepository.lidMapping`, `isLidUser`, `isPnUser`, `jidNormalizedUser`, `remoteJidAlt`, `participantAlt`, `WAMessageAddressingMode`. CaramelBaileys menambahkan `LidJidConverter` + `attachLidJidAutoConverter`.

#### `LidJidConverter`

```js
import { LidJidConverter } from 'caramel-baileys'

const conv = new LidJidConverter(sock) // memakai sock.signalRepository.lidMapping

await conv.getLIDForPN('6281234567890@s.whatsapp.net') // '123456@lid' | null
await conv.getLIDsForPNs(['a@s.whatsapp.net', 'b@s.whatsapp.net']) // LIDMapping[] | null
await conv.getPNForLID('123456@lid') // '6281234567890@s.whatsapp.net' | null
await conv.getPNsForLIDs(['123456@lid']) // LIDMapping[] | null
await conv.storeLIDPNMappings([{ pn: '6281234567890@s.whatsapp.net', lid: '123456@lid' }])

conv.isLidUser('123456@lid') // true
conv.isPnUser('628@s.whatsapp.net') // true
conv.normalize('628:5@s.whatsapp.net') // '628@s.whatsapp.net' (strip device, c.us->s.whatsapp.net)
await conv.resolveJidForms(jid, alt) // { lid?, pn? }

// re-export juga tersedia di top-level:
// isLidUser, isPnUser, jidNormalizedUser
```

**LIDMapping:** `{ pn: string; lid: string }`. `LIDMappingStore` (`src/Signal/lid-mapping.ts`) menyimpan mapping di `lid-mapping`, cache LRU, coalescing inflight, `getLIDForPN/getLIDsForPNs/getPNForLID/getPNsForLIDs/storeLIDPNMappings`, fallback USync.

#### `attachLidJidAutoConverter`

```js
import { attachLidJidAutoConverter, CARAMEL_LID_CONVERTED_EVENT } from 'caramel-baileys'

const { converter, emitter, detach } = attachLidJidAutoConverter(sock, {
	emitOnSocket: false, // default false; juga emit di sock.ev (via cast)
	convertParticipant: true // default true
})

// event 'caramel.messages.lid-converted'
emitter.on('caramel.messages.lid-converted', event => {
	for (const m of event.messages) {
		console.log({
			remoteJid: m.remoteJid,
			remoteJidPn: m.remoteJidPn, // phone-number form
			remoteJidLid: m.remoteJidLid, // LID form
			participant: m.participant,
			participantPn: m.participantPn,
			participantLid: m.participantLid,
			key: m.key, // key dengan remoteJidAlt/participantAlt terisi
			originalKey: m.originalKey,
			message: m.message
		})
	}
})

// jika emitOnSocket: sock.ev.on('caramel.messages.lid-converted', ...)

detach() // lepas listener messages.upsert
```

`CARAMEL_LID_CONVERTED_EVENT === 'caramel.messages.lid-converted'`. `event.type` = tipe `messages.upsert`. Konversi error tidak memutus aliran event. Membaca `key.remoteJidAlt` / `key.participantAlt` dulu lalu `lidMapping`, mengisi `remoteJidAlt`/`participantAlt`.

### 6.2 Logger Buffer Cleaner

`CaramelLogger implements ILogger` (pino-compatible `level`, `child`, `trace/debug/info/warn/error`), ring buffer terbatas, **redaksi** key sensitif, **truncate**, `clean/clear/flush/getBufferedLogs`, auto-clean. `createCleanLogger`.

```js
import { createCleanLogger, CaramelLogger } from 'caramel-baileys'

const logger = createCleanLogger({
	level: 'info', // default 'info'
	maxBufferedLogs: 1000, // ring buffer, default 1000
	maxStringLength: 2048, // truncate, default 2048
	maxDepth: 6, // kedalaman objek, default 6
	redactKeys: ['mySecretField'], // tambahan (case-insensitive substring); default sudah redaksi password/secret/token/key/auth/creds/signature/noiseKey/advSecretKey/session/...
	sink: entry => {
		/* forward ke pino/file */
	},
	bindings: { app: 'bot' }
})

// pino-style
logger.info('halo') // string-only
logger.info({ msgId: '1', token: 'x' }, 'kirim') // token -> '[REDACTED]'
logger.warn({ err }, 'gagal')
logger.error({ err }, 'fatal')

logger.child({ sessionId: 's1' }).info('child log')

// buffer
logger.getBufferedLogs() // CaramelLogEntry[] copy { time, level, msg?, obj? }
logger.clean() // clear + return jumlah removed
logger.clear() // clear
logger.flush() // return copy + clear

// auto-clean
logger.startAutoClean(60_000) // setInterval(clean); unref
logger.stopAutoClean()

// pakai sebagai logger Baileys
const sock = makeWASocket({ auth: state, logger })

// atau class langsung
const l2 = new CaramelLogger({ maxBufferedLogs: 500 })
```

Redaksi key `key`, `private`, `secret`, `token`, `auth`, `creds`, `credentials`, `password`, `signature`, `noiseKey`, `advSecretKey`, `apiKey`, `authorization`, `session`, `cookie`, dll. `Buffer`/`Uint8Array` → `[Buffer N bytes]`. `Error` → `{name,message,stack}`. `sessionId` **tidak** di-redaksi.

### 6.3 Faster Response

#### `makeFastWASocket` + `FAST_RESPONSE_DEFAULTS`

```js
import { makeFastWASocket } from 'caramel-baileys'

const sock = makeFastWASocket({ auth: state /*, logger, ...override */ })
```

`applyFastResponseDefaults(config)`:

- **FAST_RESPONSE_DEFAULTS**: `syncFullHistory:false`, `markOnlineOnConnect:false`, `enableAutoSessionRecreation:true`, `enableRecentMessageCache:true`, `retryRequestDelayMs:100`, `maxMsgRetryCount:3`, `connectTimeoutMs:15000`, `keepAliveIntervalMs:20000`, `defaultQueryTimeoutMs:30000`, `transactionOpts:{maxCommitRetries:3, delayBetweenTriesMs:500}`.
- membuat cache `@cacheable/node-cache`, mengisi `msgRetryCounterCache`, `userDevicesCache`, `callOfferCache`, `placeholderResendCache`, `mediaCache`.
- membungkus `auth.keys` dengan `makeCacheableSignalKeyStore`.
- `getMessage` dibungkus cache; `cachedGroupMetadata` dibungkus cache per-JID. `undefined` tidak di-cache. User config menang.

```js
const base = applyFastResponseDefaults({ auth: state })
// base siap dipakai makeWASocket, atau:
const sock = makeWASocket(base)
```

#### `makeCacheableSignalKeyStore`

```js
import { makeCacheableSignalKeyStore } from 'caramel-baileys'

const keys = makeCacheableSignalKeyStore(state.keys, logger /*, cacheStore */)
const sock = makeWASocket({ auth: { creds: state.creds, keys } })
```

#### `createFastCaches()`

```js
const { msgRetryCounterCache, userDevicesCache, callOfferCache, placeholderResendCache, mediaCache } =
	createFastCaches()
// @cacheable/node-cache; operasi async; CacheStore { get, set, del, flushAll }
```

#### `wrapGetMessageWithCache` / `wrapCachedGroupMetadata`

```js
const getMessage = wrapGetMessageWithCache(async key => store.getMessage(key), cache, /* ttlSeconds */ 3600)
const cachedGroupMetadata = wrapCachedGroupMetadata(async jid => fetchGroup(jid), cache, 60)
const sock = makeWASocket({ auth, getMessage, cachedGroupMetadata })
```

#### `FAST_RESPONSE_DEFAULTS` (bisa di-spread)

```js
import { FAST_RESPONSE_DEFAULTS } from 'caramel-baileys'
const sock = makeWASocket({ ...FAST_RESPONSE_DEFAULTS, auth: state })
```

**Catatan performa tambahan Baileys upstream:** `msgRetryCounterCache`, `userDevicesCache`, `callOfferCache`, `placeholderResendCache`, `mediaCache`, `cachedGroupMetadata`, `getMessage`, `transactionOpts`, `syncFullHistory:false`, `markOnlineOnConnect:false`, `enableAutoSessionRecreation`, `enableRecentMessageCache`, `retryRequestDelayMs`, `maxMsgRetryCount`, `connectTimeoutMs`, `keepAliveIntervalMs`, `defaultQueryTimeoutMs`.

---

## 7. Messaging

### 7.1 `CaramelMessenger`

```js
import { createMessenger, CaramelMessenger } from 'caramel-baileys'

const messenger = createMessenger(sock) // atau new CaramelMessenger(sock)
// messenger membungkus sock.sendMessage(jid, content, options)
```

Semua metode mengembalikan `Promise<WAMessage | undefined>`. `options` = `MiscMessageGenerationOptions` (`quoted`, `ephemeralExpiration`, `mediaUploadTimeoutMs`, `statusJidList`, `broadcast`, `timestamp`, `font`, `backgroundColor`, ...).

**Media source `CaramelMediaSource` = `WAMediaUpload | string`.** `WAMediaUpload` = `Buffer | { stream: Readable } | { url: string|URL }`. **String dibungkus `{ url }`**; `getStream` mendukung `http(s)://`, `data:`, dan **path lokal**. `toWAMediaUpload(source)` diekspor.

### 7.2 Text

```js
await messenger.sendText(jid, 'Halo dunia!', {
	quoted: msg, // balas
	mentions: ['628999999999@s.whatsapp.net'],
	ephemeralExpiration: 86400
})
```

### 7.3 Document

```js
await messenger.sendDocument(jid, './laporan.pdf', {
	// path lokal, URL, Buffer, {url}, {stream}, atau string
	mimetype: 'application/pdf', // WAJIB
	fileName: 'laporan.pdf',
	caption: 'Laporan'
})

await messenger.sendDocument(jid, 'https://example.com/f.pdf', { mimetype: 'application/pdf', fileName: 'f.pdf' })
await messenger.sendDocument(jid, Buffer.from('...'), { mimetype: 'text/plain', fileName: 'a.txt' })
```

### 7.4 Audio (termasuk voice note)

```js
await messenger.sendAudio(jid, './note.ogg', { ptt: true }) // voice note
await messenger.sendAudio(jid, 'https://example.com/a.mp3', { mimetype: 'audio/mpeg' })
await messenger.sendAudio(jid, Buffer.from('...'), { ptt: false, seconds: 12, mimetype: 'audio/mp4' })
```

### 7.5 Sticker

```js
await messenger.sendSticker(jid, './sticker.webp', { isAnimated: false }) // webp
```

### 7.6 Location

```js
await messenger.sendLocation(jid, {
	degreesLatitude: -6.2,
	degreesLongitude: 106.816666,
	name: 'Jakarta',
	address: 'Jl. Sudirman'
})
```

`WALocationMessage = proto.Message.ILocationMessage`.

### 7.7 Polling (Poll)

```js
await messenger.sendPoll(jid, 'Makan apa?', ['Bakso', 'Soto', 'Mie'], {
	selectableCount: 1, // default 1; >1 multi-select
	messageSecret: undefined // 32 byte opsional
})
```

### 7.8 Contact Card (vCard)

```js
await messenger.sendContact(jid, {
	name: 'Budi',
	phoneNumber: '+62 812-3456-7890', // waid digit
	organization: 'Caramel',
	email: 'budi@example.com',
	notes: 'rekan kerja'
	// vcard: 'BEGIN:VCARD...'        // raw vCard override
})

// banyak kontak
await messenger.sendContact(jid, [
	{ name: 'A', phoneNumber: '628111111111' },
	{ name: 'B', phoneNumber: '628222222222' }
])

// util
buildContactVCard({ name: 'Budi', phoneNumber: '6281234567890' })
// 'BEGIN:VCARD\nVERSION:3.0\nFN:Budi\nTEL;type=CELL;type=VOICE;waid=6281234567890:+6281234567890\nEND:VCARD'
```

`buildContactVCard` menghasilkan vCard 3.0 `TEL;type=CELL;type=VOICE;waid=<digits>:+<digits>`. Contact content `{ contacts: { displayName, contacts: [{ displayName, vcard }] } }`.

### 7.9 Reaction

```js
await messenger.sendReaction(jid, msg.key, '👍') // emoji
await messenger.sendReaction(jid, msg.key, '') // hapus reaksi
```

`react = { key, text }`. `key` = `WAMessageKey` pesan target.

> **JID**: selalu pakai helper `jidEncode`, `jidDecode`, `jidNormalizedUser`, `areJidsSameUser`, `isJidUser`, `isLidUser`, `isPnUser`, `isJidGroup`. Jangan `split('@')`. `@s.whatsapp.net`, `@lid`, `@g.us`, `@c.us`, `@s.whatsapp.net`, `@broadcast`, `@newsletter`, `@bot`, `@hosted`, `@hosted.lid`.

---

## 8. Contoh Bot Lengkap

`bot.mjs` (ESM):

```js
import {
	makeFastWASocket,
	useDatabaseAuthState,
	createJsonFileStorage,
	createMessenger,
	createCleanLogger,
	attachLidJidAutoConverter,
	requestCustomPairingCode,
	DisconnectReason
} from 'caramel-baileys'

const logger = createCleanLogger({ level: 'info', maxBufferedLogs: 500 })
logger.startAutoClean(120_000)

const storage = createJsonFileStorage('./session-bot/auth.json')
const { state, saveCreds } = await useDatabaseAuthState(storage, { keyPrefix: 'bot:' })

const sock = makeFastWASocket({ auth: state, logger })
sock.ev.on('creds.update', saveCreds)

const messenger = createMessenger(sock)

// LID <-> JID
const { emitter, detach } = attachLidJidAutoConverter(sock, { emitOnSocket: false })
emitter.on('caramel.messages.lid-converted', event => {
	for (const m of event.messages) {
		// m.remoteJidPn / m.remoteJidLid / m.participantPn / m.participantLid tersedia
	}
})

sock.ev.on('connection.update', async update => {
	const { connection, lastDisconnect } = update
	if (connection === 'close') {
		const statusCode = lastDisconnect?.error?.output?.statusCode
		console.log('close', statusCode)
		if (statusCode !== DisconnectReason.loggedOut) {
			// produksi: bungkus pembuatan socket dengan createAutoReconnectSocket (§5.3)
			console.log('silakan reconnect...')
		}
	} else if (connection === 'open') {
		console.log('Bot terhubung!')
	}
})

if (!sock.authState.creds.registered) {
	const code = await requestCustomPairingCode(sock, '6281234567890', /* 'MYCODE12' */ undefined, { maxRetries: 3 })
	console.log('PAIRING CODE:', code)
	console.log('WhatsApp > Perangkat tertaut > Tautkan dengan nomor telepon > masukkan kode')
}

sock.ev.on('messages.upsert', async ({ messages, type }) => {
	if (type !== 'notify') return
	for (const m of messages) {
		if (m.key.fromMe) continue
		const jid = m.key.remoteJid
		if (!jid) continue
		const text = (m.message?.conversation ?? m.message?.extendedTextMessage?.text ?? '').trim()
		if (!text) continue

		if (text === '!ping') await messenger.sendText(jid, 'pong', { quoted: m })
		else if (text === '!poll') await messenger.sendPoll(jid, 'Pilih', ['A', 'B'])
		else if (text === '!lokasi') await messenger.sendLocation(jid, { degreesLatitude: -6.2, degreesLongitude: 106.8 })
		else if (text === '!kontak') await messenger.sendContact(jid, { name: 'Caramel', phoneNumber: '6281234567890' })
		else if (text === '!reaksi') await messenger.sendReaction(jid, m.key, '👍')
		else if (text === '!sticker') {
			/* await messenger.sendSticker(jid, './s.webp') */
		} else if (text === '!audio') {
			/* await messenger.sendAudio(jid, './a.ogg', { ptt: true }) */
		} else if (text === '!doc') {
			/* await messenger.sendDocument(jid, './f.pdf', { mimetype: 'application/pdf' }) */
		} else if (text === '!lid') {
			const conv = /* LidJidConverter */ null
			console.log(m.key.remoteJid, m.key.remoteJidAlt, m.key.participantAlt)
		}
	}
})

// shutdown
process.on('SIGINT', async () => {
	detach()
	logger.stopAutoClean()
	await sock.end(undefined)
	process.exit(0)
})
```

**Auto-reconnect penuh:**

```js
import { createAutoReconnectSocket } from 'caramel-baileys'

const controller = createAutoReconnectSocket(
	async () => {
		const s = makeFastWASocket({ auth: state, logger })
		s.ev.on('creds.update', saveCreds)
		s.ev.on('messages.upsert', handler)
		return s
	},
	{ initialDelayMs: 1000, maxDelayMs: 30_000, factor: 2, jitter: 0.2, maxRetries: Infinity }
)

const sock = await controller.waitForConnection(30_000)
// ...
await controller.stop()
```

**Multi-session:** lihat §5.1.

---

## 9. Referensi API

### Pasangan kode (`src/Utils/pairing-code.ts`, ekspor `src/Utils` + `caramel-baileys`)

| Simbol                                                     | Tipe                                |
| ---------------------------------------------------------- | ----------------------------------- |
| `PAIRING_CODE_LENGTH`                                      | `8`                                 |
| `PAIRING_CODE_ALPHABET`                                    | `'123456789ABCDEFGHJKMNPQRSTVWXYZ'` |
| `normalizePhoneNumber(input)`                              | `(string) => string` (Boom 400)     |
| `sanitizePairingCode(code)`                                | `(string) => string` (Boom 400)     |
| `generatePairingCode()`                                    | `() => string`                      |
| `isValidPairingCode(code)`                                 | `(string) => boolean`               |
| `sock.requestPairingCode(phoneNumber, customPairingCode?)` | `Promise<string>`                   |

### Caramel Pairing (`src/Caramel/PairingCode.ts`)

| Simbol                                                  | Tipe                                              |
| ------------------------------------------------------- | ------------------------------------------------- | ---- | ------ |
| `requestCustomPairingCode(sock, phone, custom?, opts?)` | `Promise<string>`                                 |
| `waitForSocketReady(sock, timeoutMs?)`                  | `Promise<void>`                                   |
| `RequestCustomPairingCodeOptions`                       | `{ readyTimeoutMs?; maxRetries?; retryDelayMs? }` |
| `CaramelPairingSocket`                                  | `Pick<WASocket,'requestPairingCode'               | 'ws' | 'ev'>` |

### Database Auth (`src/Caramel/DatabaseAuthState.ts`)

| Simbol                                                                                   | Tipe                                   |
| ---------------------------------------------------------------------------------------- | -------------------------------------- |
| `useDatabaseAuthState(store, opts?)`                                                     | `Promise<{ state; saveCreds; clear }>` |
| `CaramelStorageAdapter`                                                                  | `{ get; set; delete; clear? }`         |
| `UseDatabaseAuthStateOptions`                                                            | `{ credsKey?; keyPrefix? }`            |
| `createMemoryStorage()`                                                                  | `CaramelStorageAdapter`                |
| `createJsonFileStorage(filePath)`                                                        | `CaramelStorageAdapter`                |
| `initAuthCreds`, `makeCacheableSignalKeyStore`, `addTransactionCapability`, `BufferJSON` | dari Baileys upstream                  |

### Auto-Reconnect (`src/Caramel/AutoReconnect.ts`)

| Simbol                                      | Tipe                                                                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `createAutoReconnectSocket(factory, opts?)` | `AutoReconnectController`                                                                                                                        |
| `AutoReconnectController`                   | `{ getSocket; stop; retryCount; isStopped; waitForConnection }`                                                                                  |
| `AutoReconnectOptions`                      | `initialDelayMs/maxDelayMs/factor/jitter/maxRetries/shouldReconnect/nonReconnectableReasons/onReconnect/onMaxRetries/onSocket/onError/onStopped` |
| `CaramelSocketFactory`                      | `() => WASocket \| Promise<WASocket>`                                                                                                            |
| `NON_RECONNECTABLE_DISCONNECT_REASONS`      | `[loggedOut, connectionReplaced, forbidden, multideviceMismatch]`                                                                                |
| `getDisconnectStatusCode(error)`            | `number \| undefined`                                                                                                                            |
| `DisconnectReason`                          | enum (upstream)                                                                                                                                  |

### Multi-Session (`src/Caramel/MultiSession.ts`)

| Simbol                                           | Tipe                                                                                                     |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `MultiSessionManager`                            | class extends `EventEmitter`                                                                             |
| `MultiSessionManagerOptions`                     | `{ authProvider; socketFactory?; socketConfig?; autoReconnect?; reconnectDelayMs? }`                     |
| `SessionAuth`                                    | `{ state; saveCreds? }`                                                                                  |
| `MultiSessionAuthProvider`                       | `(sessionId) => SessionAuth \| Promise<SessionAuth>`                                                     |
| `createSession(sessionId, config?)`              | `Promise<WASocket>`                                                                                      |
| `getSession(sessionId)`                          | `WASocket \| undefined`                                                                                  |
| `listSessions()`                                 | `string[]`                                                                                               |
| `listSessionInfo()`                              | `SessionInfo[]`                                                                                          |
| `sendMessage(sessionId, jid, content, options?)` | `Promise<WAMessage \| undefined>`                                                                        |
| `destroySession(sessionId)`                      | `Promise<void>`                                                                                          |
| `destroyAll()`                                   | `Promise<void>`                                                                                          |
| events                                           | `session.created`, `session.destroyed`, `session.connection`, `session.error`, `creds.update`, `message` |

### LID ↔ JID (`src/Caramel/LidJid.ts`)

| Simbol                                                                               | Tipe                               |
| ------------------------------------------------------------------------------------ | ---------------------------------- |
| `LidJidConverter`                                                                    | class `constructor(sock)`          |
| `getLIDForPN`, `getLIDsForPNs`, `getPNForLID`, `getPNsForLIDs`, `storeLIDPNMappings` | `Promise<...>`                     |
| `resolveJidForms(jid?, alt?)`                                                        | `Promise<{lid?; pn?}>`             |
| `isLidUser`, `isPnUser`, `normalize`/`jidNormalizedUser`                             | `boolean` / `string`               |
| `attachLidJidAutoConverter(sock, opts?)`                                             | `{ converter; emitter; detach }`   |
| `CARAMEL_LID_CONVERTED_EVENT`                                                        | `'caramel.messages.lid-converted'` |
| `LidConvertedEvent`, `LidConvertedMessage`                                           | types                              |
| `LIDMapping`                                                                         | `{ pn; lid }`                      |
| `remoteJidAlt`, `participantAlt`, `WAMessageAddressingMode`                          | upstream                           |
| `LIDMappingStore` (`src/Signal/lid-mapping`)                                         | `signalRepository.lidMapping`      |

### Logger Buffer Cleaner (`src/Caramel/LoggerBufferCleaner.ts`)

| Simbol                                                                                               | Tipe                                                                      |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `CaramelLogger` implements `ILogger`                                                                 | class                                                                     |
| `createCleanLogger(opts?)`                                                                           | `CaramelLogger`                                                           |
| `CaramelLoggerOptions`                                                                               | `level/maxBufferedLogs/maxStringLength/maxDepth/redactKeys/sink/bindings` |
| `CaramelLogEntry`                                                                                    | `{ time; level; msg?; obj? }`                                             |
| `clean():number`, `clear():void`, `flush():CaramelLogEntry[]`, `getBufferedLogs():CaramelLogEntry[]` |                                                                           |
| `startAutoClean(ms)`, `stopAutoClean()`                                                              |                                                                           |
| `child(obj)`                                                                                         | `ILogger`                                                                 |
| `ILogger` (`src/Utils/logger`)                                                                       | `{ level; child; trace; debug; info; warn; error }`                       |

### Faster Response (`src/Caramel/FastResponse.ts`)

| Simbol                                                           | Tipe                                                                                                            |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `makeFastWASocket(config)`                                       | `WASocket`                                                                                                      |
| `applyFastResponseDefaults(config)`                              | `UserFacingSocketConfig`                                                                                        |
| `FAST_RESPONSE_DEFAULTS`                                         | `Partial<SocketConfig>`                                                                                         |
| `createFastCaches()`                                             | `FastCaches` (`msgRetryCounterCache`,`userDevicesCache`,`callOfferCache`,`placeholderResendCache`,`mediaCache`) |
| `makeCacheableSignalKeyStore`                                    | dari Baileys upstream                                                                                           |
| `wrapGetMessageWithCache(fn, cache, ttlSeconds?)`                | `SocketConfig['getMessage']`                                                                                    |
| `wrapCachedGroupMetadata(fn, cache, ttlSeconds?)`                | `SocketConfig['cachedGroupMetadata']`                                                                           |
| `CacheStore`, `PossiblyExtendedCacheStore`, `DEFAULT_CACHE_TTLS` | upstream                                                                                                        |

### Messaging (`src/Caramel/Messenger.ts`)

| Simbol                                                                                                                          | Tipe                            |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `CaramelMessenger` / `createMessenger(sock)`                                                                                    | class / factory                 |
| `sendText(jid, text, opts?)`                                                                                                    | `Promise<WAMessage\|undefined>` |
| `sendDocument(jid, doc, {mimetype,fileName?,caption?,...})`                                                                     |                                 |
| `sendAudio(jid, audio, {ptt?,seconds?,mimetype?,...})`                                                                          |                                 |
| `sendSticker(jid, sticker, {isAnimated?,mimetype?,...})`                                                                        |                                 |
| `sendLocation(jid, WALocationMessage, opts?)`                                                                                   |                                 |
| `sendPoll(jid, name, values, {selectableCount?,messageSecret?,...})`                                                            |                                 |
| `sendContact(jid, CaramelContact\|CaramelContact[], opts?)`                                                                     |                                 |
| `sendReaction(jid, key, emoji)`                                                                                                 |                                 |
| `CaramelMediaSource`, `CaramelSendOptions`, `CaramelContact`, ...                                                               | types                           |
| `toWAMediaUpload(source)`                                                                                                       | `WAMediaUpload`                 |
| `buildContactVCard(contact)`                                                                                                    | `string`                        |
| `AnyMessageContent`, `WAMediaUpload`, `WALocationMessage`, `PollMessageOptions`, `WAMessageKey`, `MiscMessageGenerationOptions` | upstream                        |

### Semua Baileys upstream

`caramel-baileys` mengekspor ulang semuanya: `makeWASocket` (default + named), `WASocket`, `UserFacingSocketConfig`, `SocketConfig`, `AuthenticationState`, `AuthenticationCreds`, `SignalKeyStore`, `useMultiFileAuthState`, `initAuthCreds`, `makeCacheableSignalKeyStore`, `addTransactionCapability`, `DisconnectReason`, `proto`/`WAProto`, `WAMessage*`, `AnyMessageContent`, `BinaryNode`, `jid*`, `is*`, `BufferJSON`, `delay`, `Browsers`, `fetchLatestBaileysVersion`, `getStream`, `prepareWAMessageMedia`, `downloadMediaMessage`, `generateMessageID`, ... Lihat `src/index.ts`, `src/Utils`, `src/WABinary`, `src/Types`, `src/WAProto`.

---

## 10. Penyimpanan Sesi & Keamanan

- **Auth state = kredensial jangka panjang.** `creds` (`noiseKey`, `signedIdentityKey`, `signedPreKey`, `advSecretKey`, `pairingCode`, `me`, `account`, `signalIdentities`, ...) + signal keys. Simpan seperti **SSH private key**.
- **Jangan commit** `baileys_auth_info/`, `session*.json`, `*.auth.json`, `sessions/`, `*.db`, `.env`. Lihat `.gitignore`. Jangan tempel auth state ke AI / screenshot / issue.
- Dengan `useDatabaseAuthState`, **enkripsi at rest** jika bisa; pakai DB/Redis dengan kontrol akses.
- **Logging**: `CaramelLogger`/pino `level:'silent'` di produksi; logger Caramel meredaksi `key/secret/token/creds/...`. SECURITY.md: default logger bisa bocor JID/metadata.
- **`restartRequired` (515)**: reconnect, jangan logout.
- **`loggedOut` (401)**: sesi invalid; hapus auth & re-pair. **`connectionReplaced` (440)**, **`forbidden` (403)**, **`multideviceMismatch` (411)**: stop.
- **Jangan** mass-messaging / spam / bypass anti-spam / scraping tanpa izin. Lihat `CODE_OF_CONDUCT.md`. CaramelBaileys **tidak** menambah fitur penghindaran anti-spam.

---

## 11. Troubleshooting

### "system code pairing invalid" / pairing code ditolak

1. **Kode 8 karakter**, hanya `PAIRING_CODE_ALPHABET` = `123456789ABCDEFGHJKMNPQRSTVWXYZ`. **Tanpa `0`, `I`, `L`, `O`, `U`.** `sanitizePairingCode` menormalisasi trim + hapus `-`/spasi + uppercase; **`Boom` 400** jika invalid. Pakai `isValidPairingCode(code)`.
2. **Nomor telepon internasional digit tanpa `+`**, mis. `6281234567890`. `normalizePhoneNumber` strip `+`, spasi, `-`, `.`, `()`, `tel:`, `whatsapp:`, `00`. **Bukan** nomor lokal (`0812...` → salah).
3. **Tunggu socket siap** sebelum `requestPairingCode`. Pakai `requestCustomPairingCode` (`waitForSocketReady`, `ws.isOpen`, `connection.update`). **Persist `creds`** pada `creds.update`.
4. Masukkan kode di **WhatsApp → Perangkat tertaut → Tautkan dengan nomor telepon**, bukan scan QR.
5. Jangan pakai `mobile`, `printQRInTerminal` (deprecated di v7).

### Build / TypeScript

- **Yarn 4** via Corepack; **Yarn 1** gagal. `corepack enable`.
- Node ≥ 20; build output ESM `lib/`. `yarn build`, `yarn lint` (tsc + eslint, 0 error), `yarn test`.
- `verbatimModuleSyntax`: `import type`, `.js` suffix ESM. Tab, single quote, no semicolon. `noUncheckedIndexedAccess`. `Boom` statusCode. `ILogger`.
- CJS project: Node ≥ 22 `require(esm)` atau dynamic `import`. `"type":"module"`.

### Reconnect terus-menerus

- `restartRequired` → reconnect. `loggedOut` → re-pair. `badSession` → cek auth. `connectionReplaced` → ada sesi lain.
- `createAutoReconnectSocket` `maxRetries`, `shouldReconnect`, `nonReconnectableReasons`.

### Pesan tidak terkirim / retry

- `getMessage` (cache) supaya retry bisa re-send. `msgRetryCounterCache`, `enableAutoSessionRecreation`, `enableRecentMessageCache`, `transactionOpts`. `makeFastWASocket`.
- LID↔JID: pakai `remoteJidAlt`/`participantAlt`, `LidJidConverter`, `attachLidJidAutoConverter`. `jidNormalizedUser`.

---

## 12. Lisensi & Atribusi

- **MIT**. Upstream [Baileys](https://github.com/WhiskeySockets/Baileys) © pengelola hulu; CaramelBaileys mempertahankan `LICENSE`, atribusi, dan catatan upstream. `package.json` `name`→`caramel-baileys`, `version`→`1.0.0`; `WAProto/`, `src/Defaults/baileys-version.json`, `resolutions`, `packageManager`, `.github/workflows/` tidak diubah secara manual.
- **Dual-use**: library untuk otomasi/bot/integrasi sah. **Tidak** menerima / membuat fitur yang tujuan utamanya menyalahgunakan (mass messaging, bypass anti-spam, scraping tanpa izin, menyembunyikan otomasi). Lihat `CODE_OF_CONDUCT.md`.
- **AI**: kontribusi buatan AI harus dibaca, diuji (`yarn lint`, `yarn test`), tanpa detail protokol karangan, tanpa output lisensi tidak kompatibel, dan **disclose** di PR. Lihat `CODE_OF_CONDUCT.md` § AI Policy. Jangan tempel secret/auth state ke AI.
- Keamanan: `SECURITY.md`.

---
