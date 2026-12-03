# CaramelBaileys

> A fork of [Baileys](https://github.com/WhiskeySockets/Baileys) v7 — a TypeScript WebSocket client for WhatsApp Web. No browser, no Selenium; it speaks the binary Noise/protobuf protocol directly. CaramelBaileys adds **auth & session**, **performance**, and **messaging** helpers on top of the full Baileys API.

- **Package:** `caramel-baileys` (npm public)
- **Version:** `1.0.1`
- **License:** MIT (upstream Baileys attribution + `LICENSE` preserved)
- **Module system:** ESM (`"type": "module"`); `main` `lib/index.js`, `types` `lib/index.d.ts`
- **Runtime:** Node.js >= 20 (Node >= 22 recommended for CommonJS `require` of an ESM package)
- **Build:** `yarn build` -> `lib/`
- **Docs:** [DOCS.md](./DOCS.md) (lengkap, Bahasa Indonesia); this README is the production-facing overview.

---

## Fork

CaramelBaileys is a **fork** of `whiskeysockets/Baileys`:

- `origin` = this fork, `upstream` = `https://github.com/WhiskeySockets/Baileys.git`.
- Upstream code, history, `LICENSE`, `WAProto/`, and `src/Defaults/baileys-version.json` are preserved. `WAProto/` generated files are **not** hand-edited (`npm run gen:protobuf`). `package.json` `resolutions` and `packageManager` (`yarn@4.9.2`, Yarn 4 via Corepack) are kept.
- Renamed package `name` -> `caramel-baileys`, `version` -> `1.0.0`. All upstream exports remain; Caramel adds `src/Caramel/*` (`export * from './Caramel/index.js'`) and `src/Utils/pairing-code` (`export * from './pairing-code'`).

---

## Features

### CaramelBaileys additions

**Auth & session**

- **Multi-session** — `MultiSessionManager` (`EventEmitter`): per-`sessionId`, `authProvider`, `creds.update` -> `saveCreds`, optional auto-reconnect, `createSession` / `getSession` / `listSessions` / `listSessionInfo` / `sendMessage` / `destroySession` / `destroyAll`.
- **Database auth state** — `useDatabaseAuthState(store, opts)` + `CaramelStorageAdapter` (`get` / `set` / `delete` / `clear?`); `BufferJSON`, `proto.Message.AppStateSyncKeyData.fromObject`, `initAuthCreds`, `app-state-sync-key`, `lid-mapping`, `session`, ...; `saveCreds`; `keyPrefix` / `credsKey`. `createMemoryStorage`, `createJsonFileStorage`. Bring your own SQL/Redis/SQLite. (`useMultiFileAuthState` still available.)
- **Auto-reconnect** — `createAutoReconnectSocket(factory, opts)`: exponential backoff + jitter (`initialDelayMs` / `maxDelayMs` / `factor` / `jitter`), `maxRetries`, `shouldReconnect`, `nonReconnectableReasons`, stop on `loggedOut` / `connectionReplaced` / `forbidden` / `multideviceMismatch`, immediate on `restartRequired`, `stop()`, `waitForConnection`, `getDisconnectStatusCode`, `DisconnectReason`.
- **Custom pairing code + "system code pairing invalid" fix** — `requestCustomPairingCode`, `waitForSocketReady`; patched `requestPairingCode`: `normalizePhoneNumber`, `sanitizePairingCode`, `generatePairingCode`, `isValidPairingCode`, `PAIRING_CODE_LENGTH` (8), `PAIRING_CODE_ALPHABET` (`123456789ABCDEFGHJKMNPQRSTVWXYZ`, no `0 I L O U`), `Boom` 400, `creds.update`.

**Performance**

- **LID <-> JID auto-converter** — `LidJidConverter`, `attachLidJidAutoConverter`, `caramel.messages.lid-converted`, `signalRepository.lidMapping`, `isLidUser` / `isPnUser`, `jidNormalizedUser`, `remoteJidAlt` / `participantAlt`, `LIDMapping`.
- **Logger buffer cleaner** — `CaramelLogger implements ILogger`, `createCleanLogger`: bounded ring buffer, redaction, truncation, `clean` / `clear` / `flush` / `getBufferedLogs`, `startAutoClean` / `stopAutoClean`, `child`.
- **Faster response** — `makeFastWASocket`, `applyFastResponseDefaults`, `FAST_RESPONSE_DEFAULTS`, `createFastCaches`, `makeCacheableSignalKeyStore`, `@cacheable/node-cache`, `msgRetryCounterCache`, `userDevicesCache`, `callOfferCache`, `placeholderResendCache`, `mediaCache`, `cachedGroupMetadata`, `getMessage`, `syncFullHistory: false`, `markOnlineOnConnect: false`, `enableAutoSessionRecreation`, `enableRecentMessageCache`, `transactionOpts`, `retryRequestDelayMs`, `maxMsgRetryCount`, `wrapGetMessageWithCache`, `wrapCachedGroupMetadata`.

**Messaging** — `CaramelMessenger` / `createMessenger`: text, document, audio (incl. voice note `ptt`), sticker, location, poll, contact card (vCard `waid`), reaction; `CaramelMediaSource = WAMediaUpload | string`, string -> `{ url }` (http(s) / `data:` / local path), `toWAMediaUpload`, `buildContactVCard`.

### Full Baileys upstream

Everything from Baileys v7 remains: `makeWASocket` (default + named), `WASocket`, `UserFacingSocketConfig`, `SocketConfig`, `AuthenticationState`, `AuthenticationCreds`, `SignalKeyStore`, `useMultiFileAuthState`, `initAuthCreds`, `makeCacheableSignalKeyStore`, `addTransactionCapability`, `DisconnectReason`, `proto` / `WAProto`, `WAMessage*`, `AnyMessageContent`, `BinaryNode`, `jid*` helpers, `is*` helpers, `BufferJSON`, `delay`, `Browsers`, `fetchLatestBaileysVersion`, `getStream`, `prepareWAMessageMedia`, `downloadMediaMessage`, `generateMessageID`, communities, groups, newsletters, USync, etc. See `src/index.ts`, `src/Types`, `src/WABinary`, `src/Utils`, `src/WAProto`, and [DOCS.md](./DOCS.md).

---

## Requirements

- **Node.js >= 20.0.0** (`engines`); Node >= 22 recommended. `preinstall` runs `node ./engine-requirements.js`.
- **ESM** (`"type": "module"`). **CommonJS** consumers: Node >= 22 `require('caramel-baileys')`, or `await import('caramel-baileys')`, with consumer `"type": "commonjs"`.
- **Development** of this repo requires **Yarn 4 via Corepack** (`corepack enable`; `packageManager: yarn@4.9.2`); Yarn 1 classic fails. **npm** can `npm install caramel-baileys` for consumers.

---

## Installation

### Consumer (production) — `caramel-baileys` from npm

```bash
# npm
npm install caramel-baileys

# yarn
yarn add caramel-baileys

# pnpm
pnpm add caramel-baileys
```

No need to clone this repository. The published package ships **`lib/**` (built JS + types + maps)**, **`WAProto/**`**, **`engine-requirements.js`**, **`package.json`**, **`README.md`**, **`DOCS.md`**, **`LICENSE`**. It does **not** ship `src/`, `src/__tests__`, `node_modules`, `lib` source, `WAProto` source edits, `*.test.ts`, `testMatch`, `TestData`, `tsconfig*`, `.npmrc`, `.github`, session/auth state, `*.tgz`.

### `package.json` example (consumer, production)

```json
{
	"name": "my-bot",
	"version": "1.0.0",
	"description": "WhatsApp bot using CaramelBaileys",
	"private": true,
	"type": "module",
	"main": "index.js",
	"scripts": {
		"start": "node index.js"
	},
	"dependencies": {
		"caramel-baileys": "^1.0.1"
	}
}
```

- **`"type": "module"`.** `import ... from 'caramel-baileys'`.
- **No `test` / `test:e2e` / `testMatch '**/\*.test.ts'`/`src/**tests**`/`jest`/ file-path test** in a production consumer. Those`scripts`in`caramel-baileys`are for **developing this library**;`jest`is a **devDependency**,`tsconfig.build`excludes`src/**tests**`, `npm pack`excludes`src/**tests**`, and `scripts.test`does **not** run automatically.`scripts.test`is not part of the consumer's`package.json`.
- **CJS** consumer: `"type": "commonjs"`, `"main": "index.cjs"`, `const { makeWASocket } = require('caramel-baileys')` (Node >= 22) or `await import(...)`.
- **Optional peers** (`sharp`, `audio-decode`, `jimp`, `link-preview-js`) only if you use media features; see **Dependencies** below.
- **Do not** commit `baileys_auth_info/`, `auth_info*.json`, `sessions/`, `*.db`, `.env`, `NPM_TOKEN`, `.npmrc` token, or `caramel-baileys-*.tgz`.

### Building from source (development)

```bash
git clone https://github.com/caramellls/CaramelBaileys.git
cd CaramelBaileys
corepack enable
yarn install            # Yarn 4.9.2
yarn build              # tsc -P tsconfig.build.json && tsc-esm-fix --tsconfig=tsconfig.build.json --ext=.js -> lib/
# development only:
yarn lint               # tsc && eslint src -> 0 errors
yarn test               # jest unit + integration (not for consumers)
yarn test:e2e           # e2e (bartender mock server)
```

`packageManager: "yarn@4.9.2"`. Node >= 20. `WAProto/` generated; `npm run gen:protobuf`. Do not hand-edit `WAProto/`, `src/Defaults/baileys-version.json`, `.github/workflows/`, `package.json` `resolutions`.

---

## Quick Start

### ESM (`"type": "module"`)

```js
import { makeWASocket, useMultiFileAuthState, DisconnectReason } from 'caramel-baileys'
import pino from 'pino'

const { state, saveCreds } = await useMultiFileAuthState('./auth_info')
const sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }) })

sock.ev.on('creds.update', saveCreds)

sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
	if (connection === 'close') {
		const statusCode = lastDisconnect?.error?.output?.statusCode
		if (statusCode !== DisconnectReason.loggedOut) {
			// reconnect; see createAutoReconnectSocket
		}
	} else if (connection === 'open') {
		// connected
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

// Pairing code (if not registered). Phone = international digits, no '+'.
if (!sock.authState.creds.registered) {
	const code = await sock.requestPairingCode('6281234567890', /* custom 8-char, optional */ 'MYCODE12')
	console.log('Pairing code:', code)
}
```

### CommonJS (`"type": "commonjs"`, Node >= 22)

```js
const { makeWASocket, useMultiFileAuthState } = require('caramel-baileys')

async function main() {
	const { state, saveCreds } = await useMultiFileAuthState('./auth_info')
	const sock = makeWASocket({ auth: state })
	sock.ev.on('creds.update', saveCreds)
	// ...
}

main().catch(console.error)
```

---

## Caramel quick reference

```js
import {
	// pairing
	requestCustomPairingCode,
	waitForSocketReady, // sock.requestPairingCode(phone, custom?) is a socket method
	normalizePhoneNumber,
	sanitizePairingCode,
	generatePairingCode,
	isValidPairingCode,
	PAIRING_CODE_LENGTH,
	PAIRING_CODE_ALPHABET,
	// auth / session
	useDatabaseAuthState,
	createMemoryStorage,
	createJsonFileStorage, // CaramelStorageAdapter
	createAutoReconnectSocket,
	getDisconnectStatusCode,
	NON_RECONNECTABLE_DISCONNECT_REASONS,
	DisconnectReason,
	MultiSessionManager,
	useMultiFileAuthState,
	initAuthCreds,
	makeCacheableSignalKeyStore,
	addTransactionCapability,
	// performance
	LidJidConverter,
	attachLidJidAutoConverter,
	CARAMEL_LID_CONVERTED_EVENT,
	isLidUser,
	isPnUser,
	jidNormalizedUser,
	CaramelLogger,
	createCleanLogger,
	makeFastWASocket,
	applyFastResponseDefaults,
	FAST_RESPONSE_DEFAULTS,
	createFastCaches,
	wrapGetMessageWithCache,
	wrapCachedGroupMetadata,
	// messaging
	CaramelMessenger,
	createMessenger,
	toWAMediaUpload,
	buildContactVCard,
	// upstream
	makeWASocket,
	proto,
	WAMessageKey,
	AnyMessageContent,
	WALocationMessage,
	PollMessageOptions
} from 'caramel-baileys'
```

See [DOCS.md](./DOCS.md) for full Indonesian documentation, examples, API reference, and troubleshooting.

---

## Dependencies

### Runtime dependencies (`caramel-baileys`)

These are installed automatically when you `npm install caramel-baileys`. Do **not** need to add them yourself, but versions are pinned/ranges by the package:

| Package                 | Range      | Purpose                                                                                                                                    |
| ----------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `@cacheable/node-cache` | `^1.4.0`   | in-memory caches (signal store, `msgRetryCounterCache`, `userDevicesCache`, `callOfferCache`, `placeholderResendCache`, `mediaCache`, ...) |
| `@hapi/boom`            | `^9.1.3`   | `Boom` errors with `output.statusCode` (`400`, `401`, `403`, `408`, `409`, `411`, `428`, `440`, `500`, `515`, ...)                         |
| `async-mutex`           | `^0.5.0`   | mutexes (auth writes, cache, DB auth storage)                                                                                              |
| `libsignal`             | `^6.0.0`   | Signal protocol (`@privacyresearch` bridge; sessions, prekeys, sender keys)                                                                |
| `lru-cache`             | `^11.1.0`  | `LIDMappingStore` LRU                                                                                                                      |
| `music-metadata`        | `^11.12.3` | audio/media metadata                                                                                                                       |
| `p-queue`               | `^9.0.0`   | `addTransactionCapability` queues                                                                                                          |
| `pino`                  | `^9.6`     | `ILogger` default logger                                                                                                                   |
| `protobufjs`            | `^7.5.6`   | protobuf                                                                                                                                   |
| `whatsapp-rust-bridge`  | `0.5.4`    | WhatsApp bridge                                                                                                                            |
| `ws`                    | `^8.13.0`  | WebSocket                                                                                                                                  |

### Peer dependencies (optional)

| Package           | Range    | Optional                                                  | Purpose                   |
| ----------------- | -------- | --------------------------------------------------------- | ------------------------- |
| `audio-decode`    | `^2.1.3` | yes (`peerDependenciesMeta`)                              | audio decoding            |
| `jimp`            | `^1.6.1` | yes                                                       | image processing          |
| `link-preview-js` | `^3.0.0` | yes                                                       | link previews             |
| `sharp`           | `*`      | yes (not in `peerDependenciesMeta`, optional in practice) | image resizing/thumbnails |

Install only what you use, e.g. `npm i sharp`, `npm i link-preview-js`, `npm i audio-decode`, `npm i jimp`.

### Development dependencies (not needed to _use_ the package; `jest` not shipped to consumers)

`@eslint/eslintrc`, `@eslint/js`, `@types/*`, `@typescript-eslint/*`, `@whiskeysockets/eslint-config`, `conventional-changelog*`, `esbuild-register`, `eslint*`, `jest`, `jiti`, `json`, `link-preview-js`, `open`, `pino-pretty`, `prettier`, `protobufjs-cli`, `release-it`, `ts-jest`, `tsx`, `tsc-esm-fix`, `typedoc`, `typescript`, etc. See `package.json` `devDependencies`. `yarn install` in this repo installs them; consumers installing `caramel-baileys` do not need them.

### Consumer `package.json` dependency block

```json
{
	"dependencies": {
		"caramel-baileys": "^1.0.1",
		"pino": "^9.6"
	},
	"optionalDependencies": {
		"sharp": "*",
		"link-preview-js": "^3.0.0",
		"audio-decode": "^2.1.3",
		"jimp": "^1.6.1"
	},
	"devDependencies": {}
}
```

`pino` optional but you may pass your own `ILogger`. **`caramel-baileys` ships `lib` + `WAProto`.**

### Published package `files`

```json
"files": ["lib/**/*", "WAProto/**/*", "engine-requirements.js", "DOCS.md", "README.md"]
```

`prepack` + `prepare` = `npm run build`. `scripts` (`build`, `lint`, `test`, `test:e2e`, `prepare`, `prepack`, ...) remain in `package.json`, but **production consumers don't run `test`**; **`scripts.test` references `node_modules/jest/bin/jest.js` + `**/\*.test.ts`, which are development-only**. `npm pack`excludes`src/**tests**`.

---

## Publishing (maintainers)

```bash
# working tree must be clean
git status
yarn build && yarn lint && yarn test

npm login                 # or NPM_TOKEN + .npmrc (gitignored): //registry.npmjs.org/:_authToken=${NPM_TOKEN}
npm publish --dry-run
npm version patch         # 1.0.1 -> 1.0.2 ; requires clean git tree
npm publish --access public
git push origin main --follow-tags
```

- `npm version patch` **requires a clean git working directory.** `yarn.lock`, `README.md`, `package.json` must be committed.
- Cannot publish the **same version twice**: `npm error You cannot publish over the previously published versions`.
- `repository.url` should be `git+https://github.com/caramellls/CaramelBaileys.git` (`npm pkg fix`; `npm pkg set repository.url=... repository.type=git`).
- `.npmrc` token **not** committed; `.gitignore`. `caramel-baileys-*.tgz` **not** committed.
- `npm pack` runs `prepack` + `prepare`.

---

## Security

- **Auth state is a long-lived credential.** `creds` + Signal keys; store like an SSH private key; encrypt at rest; **do not commit** `baileys_auth_info/`, `auth_info*.json`, `sessions/`, `*.db`, `.env`.
- Logging can leak JIDs/metadata; `CaramelLogger` redacts sensitive keys; pino `level: 'silent'` in production.
- **Dual-use library.** No mass-messaging, anti-spam evasion, scraping without consent, or ToS-breaking automation. See upstream [CODE_OF_CONDUCT](https://github.com/WhiskeySockets/Baileys/blob/master/CODE_OF_CONDUCT.md).
- Vulnerabilities: see upstream [SECURITY](https://github.com/WhiskeySockets/Baileys/blob/master/SECURITY.md).
- **Don't paste tokens / auth state** anywhere.

---

## Project layout

```
src/
  Caramel/      CaramelBaileys additions (PairingCode, DatabaseAuthState, AutoReconnect, MultiSession, LidJid, LoggerBufferCleaner, FastResponse, Messenger)
  Socket/       high-level socket
  Signal/       Signal protocol + LID mapping
  Utils/        auth, media, pairing-code, ...
  Types/        public types
  WABinary/     binary node + JID
  WAUSync/      USync
  Defaults/     constants
  __tests__/    development tests (not shipped in npm)
WAProto/        generated protobuf (do not hand-edit)
lib/            build output (gitignored; shipped in npm)
```

---

## Contributing

- Conventional commits; no emoji. `yarn lint` 0 errors + `yarn test` green. **Disclose AI authorship.** See upstream [CODE_OF_CONDUCT](https://github.com/WhiskeySockets/Baileys/blob/master/CODE_OF_CONDUCT.md) and [SECURITY](https://github.com/WhiskeySockets/Baileys/blob/master/SECURITY.md). This package publishes only `README.md`, `DOCS.md`, `LICENSE`, `lib`, `WAProto`, `engine-requirements.js`.

---

## License

MIT. Upstream Baileys (c) its maintainers; CaramelBaileys retains `LICENSE`, attribution, and upstream notices. See [LICENSE](./LICENSE).

---

## Documentation

**Full docs:** [DOCS.md](./DOCS.md) (Bahasa Indonesia, complete usage, JS examples, API reference, troubleshooting).
