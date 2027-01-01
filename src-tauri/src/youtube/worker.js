(function() {
	// node_modules/bgutils-js/dist/utils/constants.js
	var GOOG_BASE_URL = "https://jnn-pa.googleapis.com";
	var YT_BASE_URL = "https://www.youtube.com";
	var GOOG_API_KEY = "AIzaSyDyT5W0Jh49F30Pqqtyfdf7pDLFKLJoAnw";
	// node_modules/bgutils-js/dist/utils/helpers.js
	var base64urlCharRegex = /[-_.]/g;
	var base64urlToBase64Map = {
		"-": "+",
		_: "/",
		".": "="
	};
	var DeferredPromise = class {
		promise;
		resolve;
		reject;
		constructor() {
			this.promise = new Promise((resolve, reject) => {
				this.resolve = resolve;
				this.reject = reject;
			});
		}
	};
	var BgError = class extends TypeError {
		info;
		constructor(message, info) {
			super(message);
			this.name = "BgError";
			if (info) this.info = info;
		}
	};
	function base64ToU8(base64) {
		let base64Mod;
		if (base64urlCharRegex.test(base64)) base64Mod = base64.replace(base64urlCharRegex, function(match) {
			return base64urlToBase64Map[match];
		});
		else base64Mod = base64;
		base64Mod = atob(base64Mod);
		return new Uint8Array([...base64Mod].map((char) => char.charCodeAt(0)));
	}
	function u8ToBase64(u8, base64url = false) {
		const result = btoa(String.fromCharCode(...u8));
		if (base64url) return result.replace(/\+/g, "-").replace(/\//g, "_");
		return result;
	}
	function buildURL(endpointName, useYouTubeAPI) {
		return `${useYouTubeAPI ? YT_BASE_URL : GOOG_BASE_URL}/${useYouTubeAPI ? "api/jnn/v1" : "$rpc/google.internal.waa.v1.Waa"}/${endpointName}`;
	}
	// node_modules/bgutils-js/dist/utils/EventEmitterLike.js
	var EventEmitterLike = class {
		#listeners = /* @__PURE__ */ new Map();
		#onceWrappers = /* @__PURE__ */ new Map();
		emit(type, ...args) {
			const listeners = this.#listeners.get(type);
			if (!listeners || listeners.size === 0) return;
			for (const listener of [...listeners]) listener(...args);
		}
		on(type, listener) {
			let listeners = this.#listeners.get(type);
			if (!listeners) {
				listeners = /* @__PURE__ */ new Set();
				this.#listeners.set(type, listeners);
			}
			listeners.add(listener);
		}
		once(type, listener) {
			const wrapper = (...args) => {
				this.off(type, listener);
				listener(...args);
			};
			let wrappersByType = this.#onceWrappers.get(listener);
			if (!wrappersByType) {
				wrappersByType = /* @__PURE__ */ new Map();
				this.#onceWrappers.set(listener, wrappersByType);
			}
			wrappersByType.set(type, wrapper);
			this.on(type, wrapper);
		}
		off(type, listener) {
			const listeners = this.#listeners.get(type);
			if (!listeners) return;
			let target = listener;
			const wrappersByType = this.#onceWrappers.get(listener);
			if (wrappersByType) {
				const onceWrapper = wrappersByType.get(type);
				if (onceWrapper) {
					target = onceWrapper;
					wrappersByType.delete(type);
					if (wrappersByType.size === 0) this.#onceWrappers.delete(listener);
				}
			}
			listeners.delete(target);
			if (listeners.size === 0) this.#listeners.delete(type);
		}
		removeAllListeners(type) {
			if (!type) {
				this.#listeners.clear();
				this.#onceWrappers.clear();
				return;
			}
			this.#listeners.delete(type);
			for (const [listener, wrappersByType] of this.#onceWrappers.entries()) {
				wrappersByType.delete(type);
				if (wrappersByType.size === 0) this.#onceWrappers.delete(listener);
			}
		}
	};
	// node_modules/bgutils-js/dist/core/BotGuardClient.js
	var BotGuardClient = class BotGuardClient extends EventEmitterLike {
		vm;
		program;
		userInteractionElement;
		syncSnapshotFunction;
		deferredVmFunctions = new DeferredPromise();
		defaultTimeout = 3e3;
		on(type, listener) {
			super.on(type, listener);
		}
		off(type, listener) {
			super.off(type, listener);
		}
		constructor(options) {
			super();
			if (!options.globalObject || !options.globalName || !options.program) throw new BgError("Invalid options", { options });
			this.userInteractionElement = options.userInteractionElement;
			this.vm = options.globalObject[options.globalName];
			this.program = options.program;
		}
		/**
		* Factory method to create and load a BotGuardClient instance.
		* @param options - Configuration options for the BotGuardClient.
		* @returns A loaded BotGuardClient instance.
		*/
		static async create(options) {
			return await new BotGuardClient(options).load();
		}
		async load() {
			if (!this.vm) throw new BgError("EGOU: BotGuard unavailable");
			if (!this.vm.a) throw new BgError("ELIU: BotGuard initialization function unavailable");
			const vmSetupCallback = (asyncSnapshotFunction, shutdownFunction, passEventFunction, checkCameraFunction) => {
				this.deferredVmFunctions.resolve({
					asyncSnapshotFunction,
					shutdownFunction,
					passEventFunction,
					checkCameraFunction
				});
			};
			/**
			* NOTE:
			* The descriptions in the following functions are referring to the respective
			* Google Clearcut (https://www.google.com/log?format=json&hasfast=true)
			* label used by each function in the original code.
			*/
			/**
			* "/client_streamz/bg/el" (botguard/event_log)
			*/
			const logEvent = (event, elapsedTime) => {
				this.emit("record-bg-event", {
					event,
					elapsedTime
				});
			};
			/**
			* "/client_streamz/bg/cec" (botguard/client_error_count)
			*/
			const incrementClientErrorCount = (errorCode) => {
				this.emit("increment-client-error-count", { errorCode });
			};
			/**
			* "/client_streamz/bg/od/p" (botguard/output_data/payload_size maybe?)
			*/
			const recordPayloadSize = (payloadSize) => {
				this.emit("record-payload-size", { payloadSize });
			};
			/**
			* "/client_streamz/bg/od/n"
			*/
			const recordLatency = (latency, et) => {
				this.emit("record-latency", {
					latency,
					et
				});
			};
			/**
			* "/client_streamz/bg/ec" (botguard/event_count)
			*/
			const incrementEventCount = (event) => {
				this.emit("increment-bg-event-count", { event });
			};
			const loggerFunctions = [
				logEvent,
				incrementClientErrorCount,
				recordPayloadSize,
				recordLatency,
				incrementEventCount
			];
			/**
			* Telemetry logging callback passed to the VM.
			* @NOTE
			* This is a direct port of the minified code, minus the telemetry throttling logic.
			* I don't know what the event flags mean, but I noticed that 'k' is spammed every time
			* the mouse or keyboard is used on the YouTube page.
			* Maybe 'k' is for keyboard and 'h' is hardware?
			*/
			const vmTelemetryCallback = (latency, eventFlag1, eventFlag2) => {
				let event = "k";
				if (eventFlag1) event = "h";
				else if (eventFlag2) event = "u";
				incrementEventCount(event);
				logEvent(event, latency);
			};
			try {
				this.syncSnapshotFunction = await this.vm.a(this.program, vmSetupCallback, true, this.userInteractionElement, vmTelemetryCallback, [[], []], void 0, false, loggerFunctions)?.[0];
			} catch (error) {
				throw new BgError("Could not load program", { error });
			}
			return this;
		}
		/**
		* Calls a VM function with a timeout.
		* @param vmFunctionName - The name of the VM function to execute.
		* @param timeout - The timeout in milliseconds.
		* @param args - The arguments to pass to the VM function.
		*/
		async execute(vmFunctionName, timeout, ...args) {
			return await Promise.race([(async () => {
				const vmFunction = (await this.deferredVmFunctions.promise)[vmFunctionName];
				if (!vmFunction) throw new BgError(`${vmFunctionName} function not found`);
				return vmFunction(...args);
			})(), new Promise((_, reject) => setTimeout(() => reject(new BgError("VM operation timed out")), timeout))]);
		}
		/**
		* Takes a snapshot asynchronously.
		* @returns The snapshot result.
		* @example
		* ```ts
		* const result = await botguard.snapshot({
		*   contentBinding: {
		*     c: "a=6&a2=10&b=SZWDwKVIuixOp7Y4euGTgwckbJA&c=1729143849&d=1&t=7200&c1a=1&c6a=1&c6b=1&hh=HrMb5mRWTyxGJphDr0nW2Oxonh0_wl2BDqWuLHyeKLo",
		*     e: "ENGAGEMENT_TYPE_VIDEO_LIKE",
		*     encryptedVideoId: "P-vC09ZJcnM"
		*    }
		* });
		*
		* console.log(result);
		* ```
		*/
		async snapshot(args, timeout = this.defaultTimeout) {
			return await new Promise(async (resolve, reject) => {
				await this.execute("asyncSnapshotFunction", timeout, (response) => resolve(response), [
					args.contentBinding,
					args.signedTimestamp,
					args.webPoSignalOutput,
					args.skipPrivacyBuffer
				]).catch(reject);
			});
		}
		/**
		* Passes an event to the VM.
		*/
		async passEvent(args, timeout = this.defaultTimeout) {
			return this.execute("passEventFunction", timeout, args);
		}
		/**
		* Checks the "camera".
		*/
		async checkCamera(args, timeout = this.defaultTimeout) {
			return this.execute("checkCameraFunction", timeout, args);
		}
		/**
		* Shuts down the VM. Once called, the VM is no longer usable.
		*/
		async shutdown(timeout = this.defaultTimeout) {
			return this.execute("shutdownFunction", timeout);
		}
		/**
		* Takes a snapshot synchronously.
		* @returns The snapshot result.
		*/
		async snapshotSynchronous(args) {
			if (!this.syncSnapshotFunction) throw new BgError("Synchronous snapshot function not found");
			return this.syncSnapshotFunction([
				args.contentBinding,
				args.signedTimestamp,
				args.webPoSignalOutput,
				args.skipPrivacyBuffer
			]);
		}
	};
	// src/tauri/youtube-worker/backend.ts
	/**
	* Transport from the hidden youtube.com worker window to the Rust backend.
	*
	* This is the same JSON protocol the main window's bridge uses ("airipc"), with
	* the only difference that the page origin is https://www.youtube.com. Windows
	* serves the custom scheme at http://airipc.localhost (loopback, so the HTTPS
	* page may call it); everywhere else it is addressed as airipc://localhost and
	* the payload travels base64url-encoded in the query string.
	*/
	var IS_WINDOWS = /Windows/i.test(navigator.userAgent);
	var IPC_BASE = IS_WINDOWS ? "http://airipc.localhost" : "airipc://localhost";
	var WORKER_LABEL = "youtube-worker";
	/** The generation number Rust wrote into the page before this script ran. */
	var WORKER_GENERATION = Number(globalThis.__AIR_WORKER_GEN__ ?? 0);
	function toBase64Url(text) {
		const bytes = new TextEncoder().encode(text);
		let binary = "";
		const chunk = 8192;
		for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
		return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
	}
	/**
	* Calls an "air_invoke" route. Tauri's own IPC is used when the runtime injected it,
	* because WebView2 blocks the airipc scheme from this remote origin (the youtube.com
	* page is not the app's own page and its requests never reach the custom scheme).
	* The fetch path is kept only as a fallback for webviews that expose no Tauri IPC.
	*/
	async function callBackend(route, ...args) {
		const internals = globalThis.__TAURI_INTERNALS__;
		if (internals && typeof internals.invoke === "function") try {
			return await internals.invoke("air_invoke", {
				route,
				args
			});
		} catch (error) {
			throw error instanceof Error ? error : new Error(String(error));
		}
		const payload = JSON.stringify({
			route,
			args,
			window: WORKER_LABEL
		});
		const response = IS_WINDOWS ? await fetch(IPC_BASE + "/call", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: payload
		}) : await fetch(IPC_BASE + "/call?p=" + toBase64Url(payload), { method: "POST" });
		if (!response.ok) throw new Error("airipc HTTP " + response.status);
		const reply = await response.json();
		if (!reply.ok) throw new Error(reply.error || "route failed: " + route);
		return reply.value;
	}
	/** A reply to a worker request; generation lets Rust ignore replies from an old window. */
	async function sendWorkerReply(reply) {
		await callBackend("potoken:result", {
			gen: WORKER_GENERATION,
			...reply
		});
	}
	function sleep(ms) {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}
	// node_modules/bgutils-js/dist/core/WebPoMinter.js
	/**
	* Represents a Web Proof of Origin Token minter.
	*/
	var WebPoMinter = class WebPoMinter {
		mintCallback;
		constructor(mintCallback) {
			this.mintCallback = mintCallback;
		}
		/**
		* Factory method to create a WebPoMinter instance.
		* @param integrityTokenResponse - The integrity token response object.
		* @param webPoSignalOutput - The output array containing the minter function.
		*/
		static async create(integrityTokenResponse, webPoSignalOutput) {
			const getMinter = webPoSignalOutput[0];
			if (!getMinter) throw new BgError("PMD:Undefined");
			if (!integrityTokenResponse.integrityToken) throw new BgError("No integrity token provided", { integrityTokenResponse });
			const mintCallback = await getMinter(base64ToU8(integrityTokenResponse.integrityToken));
			if (!(mintCallback instanceof Function)) throw new BgError("APF:Failed");
			return new WebPoMinter(mintCallback);
		}
		/**
		* Mints a proof and returns it as a web-safe base64 string.
		* @param contentBinding - A Visitor ID, Video ID, or Data Sync ID.
		*/
		async mintAsWebsafeString(contentBinding) {
			return u8ToBase64(await this.mint(contentBinding), true);
		}
		/**
		* Mints a proof and returns it as a Uint8Array.
		* @param contentBinding - A Visitor ID, Video ID, or Data Sync ID.
		*/
		async mint(contentBinding) {
			const result = await this.mintCallback(new TextEncoder().encode(contentBinding));
			if (!result) throw new BgError("YNJ:Undefined");
			if (!(result instanceof Uint8Array)) throw new BgError("ODM:Invalid");
			return result;
		}
	};
	// src/tauri/youtube-worker/botguard.ts
	/**
	* BotGuard-backed PO token minters.
	*
	* A challenge arrives as a program plus an interpreter (inline script or a
	* URL to fetch, which the Rust side downloads from Google's hosts only).
	* Running it produces a signed snapshot; exchanging that snapshot for an
	* integrity token yields a minter that can mint PO tokens until the token
	* nears expiry.
	*/
	var REFRESH_MARGIN_MS = 6e5;
	var DEFAULT_TTL_MS = 216e5;
	var MINIMUM_LIFETIME_MS = 6e4;
	function unwrapped(value) {
		return typeof value === "string" && value.length > 0 ? value : void 0;
	}
	/** Normalises a raw attestation challenge into the shape the minter needs. */
	function readChallenge(raw) {
		const interpreterUrl = unwrapped(raw?.interpreterUrl?.privateDoNotAccessOrElseTrustedResourceUrlWrappedValue);
		const interpreterScript = unwrapped(raw?.interpreterJavascript?.privateDoNotAccessOrElseSafeScriptWrappedValue);
		const program = unwrapped(raw?.program);
		const globalName = unwrapped(raw?.globalName);
		if (!program || !globalName || !(interpreterUrl || interpreterScript)) throw new Error("BotGuard challenge is missing");
		return {
			program,
			globalName,
			...interpreterUrl ? { interpreterUrl } : {},
			...interpreterScript ? { interpreterScript } : {}
		};
	}
	async function loadInterpreter(challenge) {
		if (challenge.interpreterScript) return challenge.interpreterScript;
		const url = challenge.interpreterUrl ?? "";
		return await callBackend("potoken:interpreter", url.startsWith("//") ? "https:" + url : url);
	}
	function toWebsafe(token) {
		return token.replace(/\+/g, "-").replace(/\//g, "_");
	}
	/** Builds a minter from a fresh challenge and an integrity-token exchange. */
	async function createMinter(challenge, exchangeForToken) {
		new Function(await loadInterpreter(challenge))();
		const botguard = await BotGuardClient.create({
			program: challenge.program,
			globalName: challenge.globalName,
			globalObject: globalThis
		});
		const signals = [];
		const { token, ttlSeconds } = await exchangeForToken(await botguard.snapshot({ webPoSignalOutput: signals }));
		const minter = await WebPoMinter.create({ integrityToken: toWebsafe(token) }, signals);
		const lifetimeMs = ttlSeconds && ttlSeconds > 0 ? ttlSeconds * 1e3 : DEFAULT_TTL_MS;
		return {
			minter,
			expiresAt: Date.now() + Math.max(lifetimeMs - REFRESH_MARGIN_MS, MINIMUM_LIFETIME_MS)
		};
	}
	/**
	* Caches one minter until it nears expiry; concurrent callers share the
	* creation in flight, and `reset` forces a rebuild after a failure.
	*/
	function cachedMinter(create) {
		let current = null;
		let building = null;
		return {
			get: () => {
				if (current && Date.now() < current.expiresAt) return Promise.resolve(current);
				building ??= create().then((entry) => {
					current = entry;
					return entry;
				}).finally(() => {
					building = null;
				});
				return building;
			},
			reset: () => {
				current = null;
			}
		};
	}
	// src/tauri/youtube-worker/web-minter.ts
	/**
	* Mints PO tokens for the web client, from inside the worker window.
	* The challenge comes from YouTube's attestation endpoint in this origin,
	* and the integrity token is exchanged over grpc-web.
	*/
	var REQUEST_KEY = "O43z0dpjhgX20SCx4KAo";
	var WEB_CLIENT_VERSION = "2.20250925.01.00";
	async function fetchWebChallenge() {
		const response = await fetch("/youtubei/v1/att/get?prettyPrint=false", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				context: { client: {
					clientName: "WEB",
					clientVersion: WEB_CLIENT_VERSION,
					hl: "en",
					gl: "US"
				} },
				engagementType: "ENGAGEMENT_TYPE_UNBOUND"
			})
		});
		if (!response.ok) throw new Error(`att/get returned ${response.status}`);
		return readChallenge((await response.json()).bgChallenge);
	}
	async function exchangeWebToken(botguardResponse) {
		const response = await fetch(buildURL("GenerateIT", true), {
			method: "POST",
			headers: {
				"content-type": "application/json+protobuf",
				"x-goog-api-key": GOOG_API_KEY,
				"x-user-agent": "grpc-web-javascript/0.1"
			},
			body: JSON.stringify([REQUEST_KEY, botguardResponse])
		});
		if (!response.ok) throw new Error(`GenerateIT returned ${response.status}`);
		const [token, ttlSeconds] = await response.json();
		if (!token) throw new Error("GenerateIT returned no integrity token");
		return {
			token,
			...ttlSeconds ? { ttlSeconds } : {}
		};
	}
	var webMinter = cachedMinter(async () => createMinter(await fetchWebChallenge(), exchangeWebToken));
	async function mintWebPoToken(identifier) {
		try {
			const { minter, expiresAt } = await webMinter.get();
			return {
				token: await minter.mintAsWebsafeString(identifier),
				expiresAt
			};
		} catch (error) {
			webMinter.reset();
			throw error;
		}
	}
	// src/tauri/youtube-worker/tv-session.ts
	var TV_HEADERS = { "x-air-user-agent": "Mozilla/5.0 (ChromiumStylePlatform) Cobalt/25.lts.30.1034943-gold (unlike Gecko), Unknown_TV_Unknown_0/Unknown (Unknown, Unknown)" };
	var TV_API_KEY = "AIzaSyDyT5W0Jh49F30Pqqtyfdf7pDLFKLJoAnw";
	function captureText(source, pattern, label) {
		const value = pattern.exec(source)?.[1];
		if (!value) throw new Error(`YouTube TV page has no ${label}`);
		return value.replace(/\\u003d/g, "=");
	}
	async function fetchText(path) {
		const response = await fetch(path, { headers: TV_HEADERS });
		if (!response.ok) throw new Error(`${path} returned ${response.status}`);
		return response.text();
	}
	function readTvChallenge(config) {
		const requestKey = captureText(config, /"challengeRequestKey":"(.*?)"/, "request key");
		const params = /"challengeParams":\{"R":"(.*?[^\\])","T"/s.exec(config)?.[1];
		if (!params) throw new Error("YouTube TV config has no challenge");
		return {
			requestKey,
			challenge: readChallenge(JSON.parse(JSON.parse(`{"r":"${params}"}`).r).bgChallenge)
		};
	}
	async function generateTvIntegrityToken(requestKey, botguardResponse) {
		const response = await fetch("/api/jnn/v1/GenerateIT", {
			method: "POST",
			headers: {
				"content-type": "application/json+protobuf",
				"x-goog-api-key": TV_API_KEY
			},
			body: JSON.stringify([requestKey, botguardResponse])
		});
		if (!response.ok) throw new Error(`TV GenerateIT returned ${response.status}`);
		const [token, ttlSeconds] = await response.json();
		if (typeof token !== "string") throw new Error("TV GenerateIT returned no integrity token");
		return {
			token,
			...typeof ttlSeconds === "number" ? { ttlSeconds } : {}
		};
	}
	async function createSession() {
		const [page, config] = await Promise.all([fetchText("/tv"), fetchText("/tv_config?action_get_config=true&client=lb4&theme=cl")]);
		const livingRoomPoTokenId = captureText(page, /"LIVING_ROOM_PO_TOKEN_ID":"(.*?)"/, "living room id");
		const { requestKey, challenge } = readTvChallenge(config);
		const entry = await createMinter(challenge, (response) => generateTvIntegrityToken(requestKey, response));
		return {
			session: {
				poToken: await entry.minter.mintAsWebsafeString(livingRoomPoTokenId),
				livingRoomPoTokenId,
				visitorData: captureText(page, /"visitorData":"(.*?)"/, "visitor data"),
				clientVersion: captureText(page, /"INNERTUBE_CLIENT_VERSION":"(.*?)"/, "client version"),
				playerId: captureText(page, /\/s\/player\/([\w-]+)\//, "player id")
			},
			expiresAt: entry.expiresAt
		};
	}
	var current = null;
	var building = null;
	/** Returns the cached session, building one when it is missing or stale. */
	async function getTvSession() {
		if (current && Date.now() < current.expiresAt) return current;
		building ??= createSession().then((next) => {
			current = next;
			return next;
		}).finally(() => {
			building = null;
		});
		return building;
	}
	// node_modules/meriyah/dist/meriyah.mjs
	var packageJson = { version: "7.4.0" };
	var unicodeLookup = ((compressed, lookup) => {
		const result = /* @__PURE__ */ new Uint32Array(69632);
		let index = 0;
		let subIndex = 0;
		while (index < 2661) {
			const inst = compressed[index++];
			if (inst < 0) subIndex -= inst;
			else {
				let code = compressed[index++];
				if (inst & 2) code = lookup[code];
				if (inst & 1) result.fill(code, subIndex, subIndex += compressed[index++]);
				else result[subIndex++] = code;
			}
		}
		return result;
	})([
		-1,
		2,
		23,
		2,
		24,
		2,
		5,
		-1,
		0,
		77595648,
		3,
		42,
		2,
		3,
		0,
		14,
		2,
		60,
		2,
		61,
		3,
		0,
		3,
		0,
		0xbcdfffff,
		0,
		0xffffd7c0,
		2,
		1,
		2,
		0,
		2,
		39,
		3,
		0,
		4,
		0,
		0xfffffcfb,
		3,
		0,
		4,
		2,
		15,
		2,
		62,
		2,
		0,
		0,
		0xfffe19ff,
		0,
		0xbfffffff,
		0,
		0xffff03b6,
		2,
		63,
		0,
		0x7ff0000,
		3,
		0,
		2,
		0,
		0xffffc3ff,
		3,
		0,
		2,
		0,
		0x9fefffff,
		0,
		0x9ffffdff,
		2,
		16,
		2,
		0,
		0,
		0xffffe7ff,
		3,
		0,
		2,
		2,
		17,
		2,
		0,
		0,
		608174079,
		2,
		0,
		2,
		56,
		2,
		7,
		2,
		6,
		0,
		0xff80feff,
		3,
		0,
		2,
		2,
		1,
		3,
		0,
		3,
		0,
		0xfffeffcf,
		2,
		38,
		0,
		0xf3c5fdff,
		0,
		0xb080799f,
		0,
		0x5003ffcf,
		0,
		0xfff987ee,
		0,
		0xd36dfdff,
		0,
		0x5e023987,
		0,
		4194240,
		0,
		0xfffbbfee,
		2,
		2,
		0,
		80831,
		0,
		0xfe00ffcf,
		0,
		0xfff99fee,
		2,
		2,
		0,
		0xb0f8399f,
		0,
		196559,
		0,
		0xd63dc7ec,
		0,
		0xc3ffc718,
		0,
		8469959,
		0,
		65472,
		2,
		3,
		0,
		0xf3fffdff,
		0,
		929054175,
		0,
		65487,
		0,
		0xfffddfef,
		0,
		0xf3effdff,
		0,
		0x70603ddf,
		0,
		982991,
		2,
		3,
		2,
		0,
		0,
		0x80f07ddf,
		0,
		0xfc00ffcf,
		0,
		0xfc7fffee,
		2,
		68,
		0,
		0xff5f847f,
		0,
		851904,
		2,
		4,
		2,
		12,
		0,
		67076095,
		-1,
		2,
		69,
		0,
		0x3fffffaf,
		0,
		0xf3ff7f5f,
		-1,
		0,
		50331649,
		0,
		0xc2a003ff,
		2,
		32,
		0,
		0xfffe1fff,
		0,
		0xfeffffdf,
		2,
		18,
		2,
		139,
		-1,
		3,
		0,
		2,
		2,
		28,
		2,
		0,
		2,
		10,
		2,
		0,
		2,
		14,
		2,
		20,
		3,
		0,
		10,
		2,
		71,
		2,
		0,
		2,
		72,
		2,
		73,
		2,
		74,
		2,
		0,
		2,
		75,
		2,
		0,
		2,
		11,
		0,
		261632,
		2,
		22,
		3,
		0,
		2,
		2,
		13,
		2,
		4,
		3,
		0,
		18,
		2,
		76,
		2,
		5,
		3,
		0,
		2,
		2,
		77,
		0,
		0x803fffff,
		2,
		26,
		2,
		9,
		0,
		909311,
		3,
		0,
		2,
		0,
		814743551,
		2,
		64,
		0,
		67090432,
		3,
		0,
		2,
		2,
		40,
		2,
		0,
		2,
		6,
		2,
		0,
		2,
		29,
		2,
		8,
		0,
		0xfff0fff,
		2,
		109,
		2,
		48,
		2,
		0,
		2,
		78,
		0,
		0x7ff03ff,
		-1,
		2,
		7,
		2,
		0,
		2,
		8,
		0,
		0x9fffffff,
		0,
		67044351,
		0,
		0xbfff0080,
		2,
		0,
		2,
		27,
		3,
		0,
		2,
		2,
		50,
		0,
		0xff800,
		3,
		0,
		3,
		2,
		9,
		2,
		0,
		2,
		127,
		0,
		0xffffe3ff,
		2,
		10,
		2,
		6,
		2,
		11,
		0,
		0xfff70000,
		2,
		12,
		3,
		0,
		16,
		2,
		13,
		2,
		0,
		2,
		80,
		2,
		10,
		2,
		0,
		2,
		81,
		2,
		82,
		2,
		83,
		0,
		12288,
		2,
		51,
		0,
		1048577,
		2,
		84,
		2,
		85,
		-1,
		0,
		536805376,
		0,
		131042,
		2,
		86,
		2,
		87,
		2,
		88,
		2,
		0,
		2,
		33,
		-83,
		3,
		0,
		7,
		0,
		0xff81f,
		2,
		0,
		2,
		14,
		2,
		0,
		0,
		0x800080ff,
		2,
		19,
		3,
		89,
		2,
		2,
		0,
		-16,
		2,
		90,
		0,
		524222462,
		2,
		4,
		2,
		0,
		0,
		0xfe7fffff,
		2,
		4,
		3,
		0,
		2,
		2,
		25,
		2,
		15,
		3,
		0,
		2,
		2,
		57,
		2,
		0,
		-1,
		2,
		16,
		-16,
		3,
		0,
		206,
		-2,
		3,
		0,
		692,
		2,
		70,
		-1,
		2,
		16,
		2,
		10,
		3,
		0,
		8,
		2,
		92,
		2,
		133,
		2,
		0,
		0,
		0xbff0ffff,
		3,
		0,
		3,
		2,
		17,
		2,
		93,
		2,
		94,
		3,
		0,
		2,
		2,
		95,
		2,
		0,
		2,
		10,
		2,
		96,
		2,
		0,
		0,
		4351,
		2,
		0,
		2,
		9,
		3,
		0,
		2,
		0,
		67043391,
		0,
		0xe8ffffff,
		2,
		0,
		2,
		21,
		2,
		9,
		2,
		18,
		3,
		0,
		2,
		0,
		67076097,
		2,
		8,
		2,
		0,
		2,
		19,
		0,
		67059711,
		0,
		0xfc7fffff,
		3,
		0,
		2,
		0,
		939524103,
		0,
		8191999,
		2,
		100,
		2,
		101,
		2,
		20,
		2,
		102,
		3,
		0,
		3,
		0,
		67057663,
		3,
		0,
		349,
		2,
		47,
		2,
		103,
		2,
		7,
		-264,
		3,
		0,
		11,
		2,
		21,
		3,
		0,
		2,
		2,
		31,
		-1,
		0,
		0xe0f8007f,
		2,
		104,
		2,
		105,
		3,
		0,
		2,
		2,
		17,
		2,
		106,
		3,
		0,
		10,
		2,
		10,
		2,
		16,
		2,
		0,
		2,
		44,
		2,
		0,
		2,
		30,
		2,
		107,
		2,
		22,
		0,
		1638399,
		0,
		57344,
		2,
		108,
		3,
		0,
		3,
		2,
		18,
		2,
		23,
		2,
		24,
		2,
		5,
		2,
		25,
		2,
		0,
		2,
		8,
		2,
		110,
		-1,
		2,
		111,
		2,
		112,
		2,
		113,
		-1,
		3,
		0,
		3,
		2,
		12,
		-2,
		2,
		0,
		2,
		26,
		-3,
		0,
		536870912,
		-4,
		2,
		18,
		2,
		0,
		2,
		27,
		0,
		1,
		2,
		0,
		2,
		55,
		2,
		6,
		2,
		12,
		2,
		10,
		2,
		0,
		2,
		114,
		-1,
		3,
		0,
		4,
		2,
		10,
		2,
		28,
		2,
		115,
		2,
		7,
		2,
		0,
		2,
		116,
		2,
		0,
		2,
		117,
		2,
		118,
		2,
		119,
		2,
		0,
		2,
		9,
		3,
		0,
		9,
		2,
		19,
		2,
		29,
		2,
		30,
		2,
		120,
		2,
		46,
		-2,
		2,
		121,
		2,
		122,
		2,
		29,
		2,
		19,
		2,
		8,
		-2,
		2,
		123,
		2,
		29,
		3,
		31,
		2,
		-1,
		2,
		0,
		2,
		37,
		-2,
		0,
		0xfeeff06f,
		0,
		0x873fffff,
		-1,
		3,
		18,
		2,
		-1,
		2,
		32,
		2,
		36,
		2,
		0,
		3,
		29,
		2,
		2,
		34,
		2,
		17,
		-3,
		3,
		0,
		2,
		2,
		33,
		-1,
		2,
		0,
		2,
		34,
		2,
		0,
		2,
		34,
		2,
		0,
		2,
		45,
		2,
		0,
		0,
		0xffffbe3f,
		2,
		35,
		-7,
		2,
		0,
		0,
		203775,
		0,
		0xfe00f8fc,
		2,
		53,
		2,
		18,
		2,
		41,
		2,
		27,
		2,
		16,
		2,
		35,
		2,
		16,
		2,
		124,
		2,
		19,
		3,
		0,
		2,
		2,
		36,
		0,
		0x803fffc0,
		2,
		0,
		2,
		12,
		0,
		0xffff0004,
		2,
		149,
		2,
		0,
		2,
		52,
		0,
		4294902e3,
		0,
		5242879,
		3,
		0,
		2,
		0,
		402644511,
		-1,
		2,
		128,
		2,
		37,
		0,
		3,
		-1,
		2,
		129,
		2,
		130,
		2,
		0,
		0,
		67045375,
		2,
		38,
		0,
		0xfbedfdff,
		0,
		0xe081399f,
		0,
		2039759,
		2,
		132,
		2,
		39,
		0,
		0xff7a5,
		0,
		6,
		3,
		0,
		2,
		0,
		0xc3ff07ff,
		0,
		3,
		3,
		0,
		2,
		0,
		67043519,
		-5,
		2,
		0,
		0,
		0xff3fffff,
		0,
		0x3f000001,
		-1,
		3,
		0,
		2,
		0,
		67043345,
		-1,
		2,
		0,
		2,
		40,
		2,
		28,
		2,
		79,
		2,
		11,
		2,
		58,
		2,
		36,
		-5,
		2,
		0,
		2,
		12,
		-3,
		3,
		0,
		2,
		0,
		0x800003ff,
		2,
		134,
		0,
		0xf9bfffff,
		2,
		49,
		-2,
		2,
		135,
		0,
		0xfcffffff,
		0,
		27,
		2,
		0,
		2,
		8,
		2,
		41,
		2,
		0,
		2,
		65,
		2,
		16,
		2,
		0,
		2,
		40,
		2,
		136,
		-2,
		2,
		30,
		-2,
		2,
		0,
		2,
		43,
		2,
		54,
		2,
		42,
		2,
		43,
		2,
		137,
		2,
		44,
		0,
		8388351,
		-2,
		2,
		138,
		0,
		0xb47fffff,
		2,
		45,
		2,
		140,
		0,
		33259519,
		2,
		28,
		2,
		7,
		2,
		125,
		-7,
		2,
		19,
		2,
		46,
		0,
		0xc7ffffff,
		0,
		0x7ff0007,
		-2,
		2,
		66,
		-2,
		3,
		0,
		28,
		2,
		31,
		-3,
		3,
		0,
		3,
		2,
		141,
		3,
		0,
		6,
		2,
		47,
		3,
		0,
		9,
		2,
		36,
		-71,
		2,
		16,
		3,
		0,
		2,
		2,
		27,
		3,
		0,
		33,
		2,
		22,
		2,
		29,
		3,
		0,
		124,
		2,
		12,
		3,
		0,
		18,
		2,
		36,
		-213,
		2,
		0,
		2,
		31,
		-54,
		3,
		0,
		17,
		2,
		40,
		2,
		8,
		2,
		28,
		2,
		0,
		2,
		8,
		2,
		28,
		2,
		48,
		2,
		0,
		2,
		19,
		2,
		49,
		2,
		142,
		2,
		22,
		-13,
		2,
		0,
		2,
		50,
		-6,
		3,
		0,
		2,
		-1,
		2,
		143,
		2,
		9,
		-1,
		3,
		0,
		2,
		0,
		0xffff87ff,
		2,
		0,
		0,
		0xffff80ff,
		-2,
		0,
		8323099,
		3,
		0,
		230,
		2,
		12,
		2,
		51,
		2,
		0,
		0,
		1,
		-2,
		3,
		0,
		3,
		2,
		34,
		3,
		0,
		28,
		2,
		17,
		2,
		0,
		2,
		34,
		-240,
		2,
		144,
		3,
		0,
		9,
		2,
		145,
		2,
		146,
		2,
		147,
		3,
		0,
		11,
		2,
		7,
		-72,
		3,
		0,
		3,
		2,
		148,
		0,
		0x63ff01ff,
		-130,
		2,
		23,
		-16,
		2,
		0,
		2,
		21,
		2,
		36,
		-14,
		0,
		384,
		-1,
		0,
		0xf807e3e0,
		0,
		4071,
		0,
		15360,
		-4,
		0,
		0x9807001c,
		-1,
		0,
		3,
		-11,
		3,
		0,
		2,
		2,
		52,
		2,
		0,
		2,
		150,
		2,
		151,
		2,
		59,
		2,
		0,
		2,
		152,
		2,
		153,
		2,
		154,
		3,
		0,
		10,
		2,
		155,
		2,
		156,
		2,
		20,
		3,
		52,
		2,
		3,
		53,
		2,
		3,
		54,
		2,
		0,
		0xffffcff7,
		2,
		0,
		-16,
		2,
		0,
		2,
		91,
		2,
		0,
		0,
		2105343,
		0,
		0xf8000010,
		0,
		65534,
		-34,
		3,
		0,
		4,
		2,
		158,
		-1,
		2,
		55,
		2,
		0,
		0,
		0xf9ffff7f,
		0,
		0xffff07db,
		2,
		0,
		2,
		56,
		2,
		99,
		-3,
		2,
		0,
		0,
		0x3fff1fff,
		0,
		17407,
		-9,
		2,
		16,
		2,
		57,
		2,
		0,
		2,
		31,
		-14,
		2,
		16,
		2,
		31,
		-6,
		2,
		16,
		2,
		12,
		-6,
		2,
		8,
		0,
		0xc03fffff,
		-7,
		2,
		159,
		3,
		0,
		6,
		0,
		8323103,
		-1,
		3,
		0,
		2,
		2,
		58,
		-37,
		2,
		59,
		2,
		160,
		2,
		161,
		2,
		162,
		2,
		163,
		2,
		164,
		-105,
		2,
		23,
		-32,
		3,
		0,
		1335,
		-1,
		3,
		0,
		136,
		2,
		8,
		3,
		0,
		180,
		2,
		21,
		3,
		0,
		233,
		2,
		165,
		3,
		0,
		18,
		2,
		10,
		-77,
		3,
		0,
		16,
		2,
		10,
		-47,
		3,
		0,
		154,
		2,
		6,
		3,
		0,
		264,
		2,
		31,
		-1244,
		3,
		0,
		354,
		-20518,
		3,
		0,
		7,
		2,
		22,
		-6130,
		3,
		5,
		2,
		-1,
		0,
		69207040,
		3,
		42,
		2,
		3,
		0,
		14,
		2,
		60,
		2,
		61,
		-3,
		0,
		0xbcdf0000,
		0,
		0xffffd740,
		2,
		1,
		2,
		0,
		2,
		39,
		3,
		0,
		4,
		0,
		0xfffffc03,
		3,
		0,
		4,
		2,
		15,
		2,
		62,
		2,
		0,
		0,
		6655,
		-1,
		2,
		16,
		2,
		63,
		-1,
		2,
		0,
		0,
		2047,
		0,
		0xfffec000,
		3,
		0,
		2,
		0,
		3145727,
		0,
		0x9c00c060,
		0,
		0xfffd0000,
		2,
		22,
		2,
		55,
		3,
		0,
		2,
		0,
		131135,
		2,
		97,
		0,
		70256639,
		0,
		71303167,
		0,
		272,
		2,
		40,
		2,
		6,
		0,
		65279,
		2,
		0,
		2,
		64,
		-1,
		2,
		98,
		2,
		65,
		0,
		0xff010000,
		0,
		0xfffe0003,
		0,
		0xfff99fe1,
		0,
		600178175,
		0,
		0xb0004000,
		0,
		268632067,
		0,
		0xfff987e0,
		0,
		57540095,
		0,
		0x5e000000,
		0,
		1835008,
		0,
		0xfffbbfe0,
		2,
		67,
		2,
		66,
		0,
		33554435,
		2,
		131,
		2,
		67,
		0,
		0xb0000000,
		0,
		131075,
		0,
		0xd63dc7e8,
		0,
		67094296,
		2,
		66,
		-1,
		0,
		4294828e3,
		0,
		603979263,
		0,
		922746880,
		0,
		3,
		0,
		0xfffddfe1,
		0,
		602930687,
		0,
		0x70000000,
		0,
		393219,
		0,
		0xfffddff0,
		0,
		671088639,
		0,
		0x80704000,
		0,
		0xfc000003,
		0,
		0xfc7fffe0,
		2,
		68,
		2,
		36,
		-1,
		2,
		4,
		0,
		917503,
		2,
		36,
		-1,
		2,
		69,
		0,
		537788335,
		0,
		0xf000005f,
		-1,
		0,
		1,
		-1,
		2,
		32,
		2,
		70,
		0,
		7936,
		-3,
		2,
		0,
		0,
		0x800007ff,
		0,
		0x3c3f0000,
		0,
		0xffe1c062,
		0,
		16387,
		2,
		0,
		2,
		14,
		2,
		20,
		3,
		0,
		10,
		2,
		71,
		2,
		0,
		2,
		72,
		2,
		73,
		2,
		74,
		2,
		0,
		2,
		75,
		2,
		0,
		2,
		12,
		-1,
		2,
		22,
		3,
		0,
		2,
		2,
		13,
		2,
		4,
		3,
		0,
		18,
		2,
		76,
		2,
		5,
		3,
		0,
		2,
		2,
		77,
		0,
		0x8003ffff,
		3,
		17,
		2,
		0,
		122879,
		2,
		0,
		2,
		9,
		0,
		276824064,
		-2,
		3,
		0,
		2,
		2,
		40,
		2,
		0,
		0,
		0xffff05ff,
		2,
		0,
		2,
		29,
		2,
		8,
		-1,
		2,
		16,
		2,
		48,
		2,
		0,
		2,
		78,
		2,
		64,
		-1,
		2,
		19,
		2,
		0,
		2,
		26,
		-2,
		0,
		128,
		-2,
		2,
		25,
		2,
		9,
		0,
		8160,
		-1,
		2,
		126,
		0,
		0xfc00c001,
		2,
		0,
		2,
		35,
		2,
		0,
		2,
		79,
		0,
		0xfc00e000,
		2,
		10,
		2,
		6,
		2,
		11,
		-1,
		0,
		74440192,
		3,
		0,
		6,
		-2,
		3,
		0,
		8,
		2,
		13,
		2,
		0,
		2,
		80,
		2,
		10,
		2,
		0,
		2,
		81,
		2,
		82,
		2,
		83,
		-3,
		2,
		84,
		2,
		85,
		-3,
		2,
		86,
		2,
		87,
		2,
		88,
		2,
		0,
		2,
		33,
		-83,
		3,
		0,
		7,
		0,
		817183,
		2,
		0,
		2,
		14,
		2,
		0,
		0,
		33023,
		2,
		19,
		3,
		89,
		2,
		-17,
		2,
		90,
		0,
		524157950,
		2,
		4,
		2,
		0,
		2,
		91,
		2,
		4,
		2,
		0,
		2,
		20,
		2,
		25,
		2,
		15,
		3,
		0,
		2,
		2,
		57,
		2,
		0,
		-1,
		2,
		16,
		-16,
		3,
		0,
		206,
		-2,
		3,
		0,
		692,
		2,
		70,
		-1,
		2,
		16,
		2,
		10,
		3,
		0,
		8,
		2,
		92,
		0,
		3072,
		2,
		0,
		0,
		0x80007fff,
		2,
		10,
		3,
		0,
		2,
		2,
		22,
		2,
		93,
		2,
		94,
		3,
		0,
		2,
		2,
		95,
		2,
		0,
		2,
		10,
		2,
		96,
		0,
		0xfffff7bb,
		0,
		7,
		2,
		0,
		2,
		9,
		2,
		94,
		2,
		9,
		-1,
		0,
		0x68fc0000,
		2,
		97,
		0,
		0xffff003f,
		2,
		36,
		2,
		18,
		2,
		98,
		2,
		34,
		2,
		99,
		0,
		0x7c00ffdf,
		2,
		0,
		2,
		33,
		2,
		157,
		0,
		0xc47fffff,
		2,
		0,
		0,
		0x3e62ffff,
		0,
		939524101,
		0,
		1837055,
		2,
		100,
		2,
		101,
		2,
		20,
		2,
		102,
		3,
		0,
		3,
		0,
		7,
		3,
		0,
		349,
		2,
		47,
		2,
		103,
		2,
		7,
		-264,
		3,
		0,
		11,
		2,
		21,
		3,
		0,
		2,
		2,
		31,
		-1,
		0,
		0xa0f8007f,
		2,
		104,
		2,
		105,
		3,
		0,
		2,
		2,
		17,
		2,
		106,
		3,
		0,
		10,
		2,
		10,
		2,
		16,
		2,
		0,
		2,
		44,
		2,
		0,
		2,
		30,
		2,
		107,
		-3,
		2,
		108,
		3,
		0,
		3,
		2,
		18,
		-1,
		3,
		5,
		2,
		2,
		109,
		2,
		0,
		2,
		8,
		2,
		110,
		-1,
		2,
		111,
		2,
		112,
		2,
		113,
		-1,
		3,
		0,
		3,
		2,
		12,
		-2,
		2,
		0,
		2,
		26,
		-8,
		2,
		18,
		2,
		0,
		2,
		27,
		-1,
		2,
		0,
		2,
		55,
		2,
		6,
		2,
		29,
		2,
		10,
		2,
		0,
		2,
		114,
		-1,
		3,
		0,
		4,
		2,
		10,
		2,
		16,
		2,
		115,
		2,
		7,
		2,
		0,
		2,
		116,
		2,
		0,
		2,
		117,
		2,
		118,
		2,
		119,
		2,
		0,
		2,
		9,
		3,
		0,
		9,
		2,
		19,
		2,
		29,
		2,
		30,
		2,
		120,
		2,
		46,
		-2,
		2,
		121,
		2,
		122,
		2,
		29,
		2,
		19,
		2,
		8,
		-2,
		2,
		123,
		2,
		29,
		3,
		31,
		2,
		-1,
		2,
		0,
		2,
		37,
		-2,
		0,
		0xfeef0001,
		2,
		29,
		-1,
		3,
		18,
		2,
		-1,
		2,
		32,
		2,
		124,
		2,
		0,
		3,
		29,
		2,
		2,
		34,
		2,
		17,
		-3,
		3,
		0,
		2,
		2,
		33,
		-1,
		2,
		0,
		2,
		34,
		2,
		0,
		2,
		34,
		2,
		0,
		2,
		79,
		2,
		97,
		0,
		0xffff803f,
		2,
		35,
		-7,
		2,
		0,
		2,
		125,
		0,
		0xfe0000fc,
		2,
		57,
		2,
		18,
		2,
		41,
		2,
		35,
		2,
		16,
		0,
		3,
		2,
		16,
		2,
		124,
		2,
		19,
		2,
		126,
		2,
		127,
		-1,
		0,
		2490368,
		2,
		126,
		2,
		22,
		2,
		16,
		2,
		33,
		2,
		126,
		2,
		36,
		0,
		0xffff0090,
		0,
		4718591,
		2,
		126,
		2,
		34,
		0,
		335544350,
		-1,
		2,
		128,
		0,
		0x80000fff,
		0,
		1,
		-1,
		2,
		129,
		2,
		130,
		2,
		8,
		-1,
		2,
		131,
		2,
		67,
		0,
		0xe0010000,
		0,
		3,
		2,
		132,
		0,
		0xbfffff,
		0,
		655360,
		-1,
		2,
		0,
		2,
		26,
		0,
		0x80000780,
		0,
		3,
		2,
		0,
		2,
		22,
		0,
		176,
		-5,
		2,
		0,
		2,
		57,
		0,
		0xf000000,
		-1,
		2,
		0,
		2,
		22,
		0,
		16,
		-1,
		2,
		0,
		0,
		16779263,
		-2,
		2,
		12,
		-1,
		2,
		36,
		-5,
		2,
		0,
		2,
		133,
		-3,
		3,
		0,
		2,
		2,
		51,
		2,
		134,
		0,
		0x8000ffff,
		0,
		2,
		-2,
		2,
		135,
		2,
		27,
		0,
		10,
		0,
		0xfffff801,
		0,
		67633151,
		0,
		0xf0010000,
		2,
		0,
		0,
		536871935,
		2,
		16,
		2,
		0,
		2,
		40,
		2,
		136,
		-5,
		2,
		0,
		0,
		1,
		2,
		54,
		2,
		57,
		0,
		1,
		2,
		137,
		2,
		22,
		-3,
		2,
		138,
		2,
		27,
		2,
		139,
		2,
		140,
		0,
		16778239,
		2,
		16,
		2,
		7,
		0,
		131072,
		-7,
		2,
		34,
		0,
		0xfffdfff4,
		2,
		9,
		-3,
		2,
		66,
		-2,
		3,
		0,
		28,
		2,
		31,
		-3,
		3,
		0,
		3,
		2,
		141,
		3,
		0,
		6,
		2,
		47,
		3,
		0,
		9,
		2,
		36,
		-71,
		2,
		16,
		3,
		0,
		2,
		2,
		27,
		3,
		0,
		33,
		2,
		22,
		0,
		126,
		3,
		0,
		124,
		2,
		12,
		3,
		0,
		18,
		2,
		36,
		-213,
		2,
		10,
		-55,
		3,
		0,
		17,
		2,
		40,
		2,
		8,
		2,
		16,
		2,
		0,
		2,
		8,
		2,
		16,
		2,
		56,
		2,
		0,
		2,
		22,
		2,
		79,
		2,
		142,
		2,
		22,
		-13,
		2,
		0,
		2,
		70,
		-6,
		3,
		0,
		2,
		-1,
		2,
		143,
		2,
		9,
		-1,
		3,
		0,
		2,
		0,
		67583,
		-1,
		2,
		106,
		-2,
		0,
		8126475,
		3,
		0,
		230,
		2,
		12,
		2,
		51,
		2,
		0,
		0,
		1,
		-2,
		3,
		0,
		3,
		2,
		34,
		3,
		0,
		28,
		2,
		17,
		2,
		0,
		2,
		34,
		-240,
		2,
		144,
		3,
		0,
		9,
		2,
		145,
		2,
		146,
		2,
		147,
		3,
		0,
		11,
		2,
		7,
		-72,
		3,
		0,
		3,
		2,
		148,
		2,
		149,
		-187,
		3,
		0,
		2,
		2,
		52,
		2,
		0,
		2,
		150,
		2,
		151,
		2,
		59,
		2,
		0,
		2,
		152,
		2,
		153,
		2,
		154,
		3,
		0,
		10,
		2,
		155,
		2,
		156,
		2,
		20,
		3,
		52,
		2,
		3,
		53,
		2,
		3,
		54,
		2,
		2,
		157,
		-57,
		3,
		0,
		4,
		2,
		158,
		-1,
		2,
		55,
		2,
		0,
		-1,
		2,
		16,
		2,
		0,
		2,
		56,
		-4,
		2,
		0,
		0,
		0x3f801fff,
		0,
		16384,
		-9,
		2,
		16,
		2,
		56,
		2,
		0,
		2,
		133,
		-14,
		2,
		16,
		2,
		133,
		-6,
		2,
		16,
		0,
		81919,
		-6,
		2,
		8,
		0,
		0xc01f3fb7,
		-7,
		2,
		159,
		3,
		0,
		6,
		2,
		124,
		-1,
		3,
		0,
		2,
		0,
		2063,
		-37,
		2,
		59,
		2,
		160,
		2,
		161,
		2,
		162,
		2,
		163,
		2,
		164,
		-138,
		3,
		0,
		1335,
		-1,
		3,
		0,
		136,
		2,
		8,
		3,
		0,
		180,
		2,
		21,
		3,
		0,
		233,
		2,
		165,
		3,
		0,
		18,
		2,
		10,
		-77,
		3,
		0,
		16,
		2,
		10,
		-47,
		3,
		0,
		154,
		2,
		6,
		3,
		0,
		264,
		2,
		31,
		-1244,
		3,
		0,
		354,
		-26654
	], [
		0xffffffff,
		0xfffffffb,
		0xf3edfdff,
		0xfffddfff,
		0xfffffffe,
		0x7fffffe,
		0xffff07ff,
		0xfffffff,
		0x7fffffff,
		0xfffff,
		0x3fffffff,
		0xe7ffffff,
		0x7ffffff,
		0x3f3fffff,
		0xffff20bf,
		0xfffeffff,
		0xffff0000,
		262143,
		536870911,
		8388607,
		0xf7ffffff,
		0xffff3fff,
		65535,
		67043328,
		0x87fffffe,
		0xffffffe0,
		2097151,
		131071,
		0xffff03ff,
		4194303,
		255,
		67108863,
		0xfffffeff,
		511,
		524287,
		63,
		127,
		0xc0ffffff,
		0xfff99fef,
		0xffbfffff,
		33554431,
		0xffff0080,
		0xff7fffff,
		67043329,
		0xfffcffff,
		67043583,
		0xfffdffff,
		0xffff000f,
		2047999,
		67043343,
		67051519,
		0x80000000,
		0xffdfffff,
		0xffff7fff,
		0xfffffdff,
		0xffffe000,
		16383,
		32767,
		67047423,
		0xffffffef,
		262083,
		20511,
		58720255,
		493567,
		1023,
		603979775,
		65536,
		602799615,
		805044223,
		0xfffff7d6,
		8191,
		0x3d7f3dff,
		0xffff3dff,
		0x7f3dffff,
		0xff7fff3d,
		0xff3dffff,
		0xffff9fff,
		33540095,
		0xffff0fff,
		15,
		0xaaff3f3f,
		0x5fdfffff,
		0xfcf1fdc,
		534519807,
		0x80020000,
		0xffff8000,
		0x3f2ffc84,
		0xf3fffd50,
		17376,
		0x7f7f7f7f,
		224,
		0xf87fffff,
		0xffff1fff,
		0xff800000,
		0xfffffffc,
		0xfffff9ff,
		0xfffe0004,
		0xfffffc00,
		0xfffffff0,
		32768,
		8289918,
		0xffff7f7f,
		0xffff33ff,
		0xfffff87f,
		0x5f7ffdff,
		0xffffffdb,
		0xfff80000,
		0xfff0000,
		0xffdf0000,
		0xffffffc0,
		486341884,
		0xffffefff,
		0xb7ffff7f,
		0x3fff3fff,
		4128527,
		0xff0fffff,
		0xffff00ff,
		0xf7ff000f,
		0xffb7f7ff,
		469499899,
		0xffffffbf,
		0xfffffd3f,
		0x91bfffff,
		3670015,
		31,
		197631,
		0xfffffff8,
		0xffffff,
		0xfffbffff,
		0xbfffbd7f,
		0xffff01ff,
		0xfff99fe0,
		0xffff4bff,
		4095,
		0xff6ff27f,
		0xfffffcff,
		1024,
		0xfffc0000,
		0xfffffb7f,
		64,
		0xfffffdbf,
		0xffe0ffff,
		0xe0fffff8,
		0xf9ffffff,
		0x6fef0000,
		262655,
		2555904,
		0xffff01f0,
		536807423,
		67043839,
		0xdfffffff,
		0xebffde64,
		0xdfdfe7bf,
		0x7bffffff,
		0xfffdfc5f,
		0xffffff7f,
		0xf7fffffd,
		4087,
		8323075,
		0x7fff6f7f,
		0xaf7fe96,
		0xaa96ea84,
		0x5ef7f796,
		0xffffbff,
		0xffffbee,
		0xffff0001
	]);
	var isIDContinue = (code) => (unicodeLookup[code >>> 5] >>> code & 1) !== 0;
	var isIDStart = (code) => (unicodeLookup[(code >>> 5) + 34816] >>> code & 1) !== 0;
	var CharTypes = [
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1032,
		0,
		0,
		2056,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		8192,
		0,
		3,
		0,
		0,
		8192,
		0,
		0,
		0,
		256,
		0,
		33024,
		0,
		0,
		242,
		242,
		114,
		114,
		114,
		114,
		114,
		114,
		594,
		594,
		0,
		0,
		16384,
		0,
		16384,
		0,
		0,
		67,
		67,
		67,
		67,
		67,
		67,
		3,
		3,
		3,
		3,
		3,
		3,
		3,
		3,
		3,
		3,
		3,
		3,
		3,
		3,
		3,
		3,
		3,
		3,
		3,
		3,
		0,
		1,
		0,
		0,
		4099,
		0,
		71,
		71,
		71,
		71,
		71,
		71,
		7,
		7,
		7,
		7,
		7,
		7,
		7,
		7,
		7,
		7,
		7,
		7,
		7,
		7,
		7,
		7,
		7,
		7,
		7,
		7,
		16384,
		0,
		16384,
		0,
		0
	];
	var isIdStart = [
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		0,
		1,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		0,
		0
	];
	var isIdPart = [
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		0,
		0,
		0,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		0,
		1,
		0,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		1,
		0,
		0,
		0,
		0,
		0
	];
	function isIdentifierStart(code) {
		return code <= 127 ? isIdStart[code] > 0 : isIDStart(code);
	}
	function isIdentifierPart(code) {
		return code <= 127 ? isIdPart[code] > 0 : isIDContinue(code) || code === 8204 || code === 8205;
	}
	function advanceChar(parser) {
		parser.column++;
		return parser.currentChar = parser.source.charCodeAt(++parser.index);
	}
	function consumePossibleSurrogatePair(parser) {
		const hi = parser.currentChar;
		if ((hi & 64512) !== 55296) return 0;
		const lo = parser.source.charCodeAt(parser.index + 1);
		if ((lo & 64512) !== 56320) return 0;
		return 65536 + ((hi & 1023) << 10) + (lo & 1023);
	}
	function consumeLineFeed(parser, state) {
		parser.currentChar = parser.source.charCodeAt(++parser.index);
		parser.flags |= 1;
		if ((state & 4) === 0) {
			parser.column = 0;
			parser.line++;
		}
	}
	function scanNewLine(parser) {
		parser.flags |= 1;
		parser.currentChar = parser.source.charCodeAt(++parser.index);
		parser.column = 0;
		parser.line++;
	}
	function isExoticECMAScriptWhitespace(ch) {
		return ch === 160 || ch === 65279 || ch === 133 || ch === 5760 || ch >= 8192 && ch <= 8203 || ch === 8239 || ch === 8287 || ch === 12288 || ch === 8201 || ch === 65519;
	}
	function toHex(code) {
		return code < 65 ? code - 48 : code - 65 + 10 & 15;
	}
	function convertTokenType(t) {
		switch (t) {
			case 0x8010002: return "NumericLiteral";
			case 0x8010003: return "StringLiteral";
			case 86021:
			case 86022: return "BooleanLiteral";
			case 86023: return "NullLiteral";
			case 65540: return "RegularExpression";
			case 67174408:
			case 67174409:
			case 132: return "TemplateLiteral";
			default:
				if ((t & 143360) === 143360) return "Identifier";
				if ((t & 4096) === 4096) return "Keyword";
				return "Punctuator";
		}
	}
	var CommentTypes = [
		"SingleLine",
		"MultiLine",
		"HTMLOpen",
		"HTMLClose",
		"HashbangComment"
	];
	function skipHashBang(parser) {
		const { source } = parser;
		if (parser.currentChar === 35 && source.charCodeAt(parser.index + 1) === 33) {
			advanceChar(parser);
			advanceChar(parser);
			skipSingleLineComment(parser, source, 0, 4, parser.tokenStart);
		}
	}
	function skipSingleHTMLComment(parser, source, state, context, type, start) {
		if (context & 2) parser.report(0);
		return skipSingleLineComment(parser, source, state, type, start);
	}
	function skipSingleLineComment(parser, source, state, type, start) {
		const { index } = parser;
		parser.tokenIndex = parser.index;
		parser.tokenLine = parser.line;
		parser.tokenColumn = parser.column;
		while (parser.index < parser.end) {
			if (CharTypes[parser.currentChar] & 8) {
				const isCR = parser.currentChar === 13;
				scanNewLine(parser);
				if (isCR && parser.index < parser.end && parser.currentChar === 10) parser.currentChar = source.charCodeAt(++parser.index);
				break;
			} else if ((parser.currentChar ^ 8232) <= 1) {
				scanNewLine(parser);
				break;
			}
			advanceChar(parser);
			parser.tokenIndex = parser.index;
			parser.tokenLine = parser.line;
			parser.tokenColumn = parser.column;
		}
		if (parser.options.onComment) {
			const loc = {
				start: {
					line: start.line,
					column: start.column
				},
				end: {
					line: parser.tokenLine,
					column: parser.tokenColumn
				}
			};
			parser.options.onComment(CommentTypes[type & 255], source.slice(index, parser.tokenIndex), start.index, parser.tokenIndex, loc);
		}
		return state | 1;
	}
	function skipMultiLineComment(parser, source, state) {
		const { index } = parser;
		while (parser.index < parser.end) if (parser.currentChar < 43) {
			let skippedOneAsterisk = false;
			while (parser.currentChar === 42) {
				if (!skippedOneAsterisk) {
					state &= -5;
					skippedOneAsterisk = true;
				}
				if (advanceChar(parser) === 47) {
					advanceChar(parser);
					if (parser.options.onComment) {
						const loc = {
							start: {
								line: parser.tokenLine,
								column: parser.tokenColumn
							},
							end: {
								line: parser.line,
								column: parser.column
							}
						};
						parser.options.onComment(CommentTypes[1], source.slice(index, parser.index - 2), index - 2, parser.index, loc);
					}
					parser.tokenIndex = parser.index;
					parser.tokenLine = parser.line;
					parser.tokenColumn = parser.column;
					return state;
				}
			}
			if (skippedOneAsterisk) continue;
			if (CharTypes[parser.currentChar] & 8) {
				if (parser.currentChar === 13) {
					state |= 5;
					scanNewLine(parser);
				} else {
					consumeLineFeed(parser, state);
					state = state & -5 | 1;
				}
			} else advanceChar(parser);
		} else if ((parser.currentChar ^ 8232) <= 1) {
			state = state & -5 | 1;
			scanNewLine(parser);
		} else {
			state &= -5;
			advanceChar(parser);
		}
		parser.report(18);
	}
	var errorMessages = {
		[0]: "Unexpected token",
		[30]: "Unexpected token: '%0'",
		[1]: "Octal escape sequences are not allowed in strict mode",
		[2]: "Octal escape sequences are not allowed in template strings",
		[3]: "\\8 and \\9 are not allowed in template strings",
		[4]: "Private identifier #%0 is not defined",
		[5]: "Illegal Unicode escape sequence",
		[6]: "Invalid code point %0",
		[7]: "Invalid hexadecimal escape sequence",
		[9]: "Octal literals are not allowed in strict mode",
		[8]: "Decimal integer literals with a leading zero are forbidden in strict mode",
		[10]: "Expected number in radix %0",
		[153]: "Invalid left-hand side assignment to a destructible right-hand side",
		[11]: "Non-number found after exponent indicator",
		[12]: "Invalid BigIntLiteral",
		[13]: "No identifiers allowed directly after numeric literal",
		[14]: "Escapes \\8 or \\9 are not syntactically valid escapes",
		[15]: "Escapes \\8 or \\9 are not allowed in strict mode",
		[16]: "Unterminated string literal",
		[17]: "Unterminated template literal",
		[18]: "Multiline comment was not closed properly",
		[19]: "The identifier contained dynamic unicode escape that was not closed",
		[20]: "Illegal character '%0'",
		[21]: "Missing hexadecimal digits",
		[22]: "Invalid implicit octal",
		[23]: "Invalid line break in string literal",
		[24]: "Only unicode escapes are legal in identifier names",
		[25]: "Expected '%0'",
		[26]: "Invalid left-hand side in assignment",
		[27]: "Invalid left-hand side in async arrow",
		[28]: "Calls to super must be in the \"constructor\" method of a class expression or class declaration that has a superclass",
		[29]: "Member access on super must be in a method",
		[31]: "Await expression not allowed in formal parameter",
		[32]: "Yield expression not allowed in formal parameter",
		[95]: "Unexpected token: 'escaped keyword'",
		[33]: "Unary expressions as the left operand of an exponentiation expression must be disambiguated with parentheses",
		[125]: "Async functions can only be declared at the top level or inside a block",
		[34]: "Unterminated regular expression",
		[35]: "Unexpected regular expression flag",
		[36]: "Duplicate regular expression flag '%0'",
		[37]: "%0 functions must have exactly %1 argument%2",
		[38]: "Setter function argument must not be a rest parameter",
		[39]: "%0 declaration must have a name in this context",
		[40]: "Function name may not contain any reserved words or be eval or arguments in strict mode",
		[41]: "The rest operator is missing an argument",
		[42]: "A getter cannot be a generator",
		[43]: "A setter cannot be a generator",
		[44]: "A computed property name must be followed by a colon or paren",
		[136]: "Object literal keys that are strings or numbers must be a method or have a colon",
		[46]: "Found `* async x(){}` but this should be `async * x(){}`",
		[45]: "Getters and setters can not be generators",
		[47]: "'%0' can not be generator method",
		[48]: "No line break is allowed after '=>'",
		[49]: "The left-hand side of the arrow can only be destructed through assignment",
		[50]: "The binding declaration is not destructible",
		[51]: "Async arrow can not be followed by new expression",
		[52]: "Classes may not have a static property named 'prototype'",
		[53]: "Class constructor may not be a %0",
		[54]: "Duplicate constructor method in class",
		[55]: "Invalid increment/decrement operand",
		[56]: "Invalid use of `new` keyword on an increment/decrement expression",
		[57]: "`=>` is an invalid assignment target",
		[58]: "Rest element may not have a trailing comma",
		[59]: "Missing initializer in %0 declaration",
		[60]: "'for-%0' loop head declarations can not have an initializer",
		[61]: "Invalid left-hand side in for-%0 loop: Must have a single binding",
		[62]: "Invalid shorthand property initializer",
		[63]: "Property name __proto__ appears more than once in object literal",
		[64]: "Let is disallowed as a lexically bound name",
		[65]: "Invalid use of '%0' inside new expression",
		[66]: "Illegal 'use strict' directive in function with non-simple parameter list",
		[67]: "Identifier \"let\" disallowed as left-hand side expression in strict mode",
		[68]: "Illegal continue statement",
		[69]: "Illegal break statement",
		[70]: "Cannot have `let[...]` as a var name in strict mode",
		[71]: "Invalid destructuring assignment target",
		[72]: "Rest parameter may not have a default initializer",
		[73]: "The rest argument must the be last parameter",
		[74]: "Invalid rest argument",
		[76]: "In strict mode code, functions can only be declared at top level or inside a block",
		[77]: "In non-strict mode code, functions can only be declared at top level, inside a block, or as the body of an if statement",
		[78]: "Without web compatibility enabled functions can not be declared at top level, inside a block, or as the body of an if statement",
		[79]: "Class declaration can't appear in single-statement context",
		[80]: "Invalid left-hand side in for-%0",
		[81]: "Invalid assignment in for-%0",
		[82]: "for await (... of ...) is only valid in async functions and async generators",
		[83]: "The first token after the template expression should be a continuation of the template",
		[85]: "`let` declaration not allowed here and `let` cannot be a regular var name in strict mode",
		[84]: "`let \n [` is a restricted production at the start of a statement",
		[86]: "Catch clause requires exactly one parameter, not more (and no trailing comma)",
		[87]: "Catch clause parameter does not support default values",
		[88]: "Missing catch or finally after try",
		[89]: "More than one default clause in switch statement",
		[90]: "Illegal newline after throw",
		[91]: "Strict mode code may not include a with statement",
		[92]: "Illegal return statement",
		[93]: "The left hand side of the for-header binding declaration is not destructible",
		[94]: "new.target only allowed within functions or static blocks",
		[96]: "'#' not followed by identifier",
		[102]: "Invalid keyword",
		[101]: "Can not use 'let' as a class name",
		[100]: "'A lexical declaration can't define a 'let' binding",
		[99]: "Can not use `let` as variable name in strict mode",
		[97]: "'%0' may not be used as an identifier in this context",
		[98]: "Await is only valid in async functions",
		[103]: "The %0 keyword can only be used with the module goal",
		[104]: "Unicode codepoint must not be greater than 0x10FFFF",
		[105]: "%0 source must be string",
		[106]: "Only a identifier or string can be used to indicate alias",
		[107]: "Only '*' or '{...}' can be imported after default",
		[108]: "'import defer' must be followed by a namespace import",
		[109]: "'import source' must be followed by a default import",
		[110]: "Trailing decorator may be followed by method",
		[111]: "Decorators can't be used with a constructor",
		[112]: "Can not use `await` as identifier in module or async func",
		[113]: "Can not use `await` as identifier in module",
		[114]: "HTML comments are only allowed with web compatibility (Annex B)",
		[115]: "The identifier 'let' must not be in expression position in strict mode",
		[116]: "Cannot assign to `eval` and `arguments` in strict mode",
		[117]: "The left-hand side of a for-of loop may not start with 'let'",
		[118]: "Block body arrows can not be immediately invoked without a group",
		[119]: "Block body arrows can not be immediately accessed without a group",
		[120]: "Unexpected strict mode reserved word",
		[121]: "Unexpected eval or arguments in strict mode",
		[122]: "Decorators must not be followed by a semicolon",
		[123]: "Calling delete on expression not allowed in strict mode",
		[124]: "Pattern can not have a tail",
		[126]: "Can not have a `yield` expression on the left side of a ternary",
		[127]: "An arrow function can not have a postfix update operator",
		[128]: "Invalid object literal key character after generator star",
		[129]: "Private fields can not be deleted",
		[131]: "Classes may not have a field called constructor",
		[130]: "Classes may not have a private element named constructor",
		[132]: "A class field initializer or static block may not contain arguments",
		[133]: "Generators can only be declared at the top level or inside a block",
		[134]: "Async methods are a restricted production and cannot have a newline following it",
		[135]: "Unexpected character after object literal property name",
		[137]: "Invalid key token",
		[138]: "Label '%0' has already been declared",
		[139]: "Label '%0' does not denote an iteration statement",
		[140]: "Undefined label '%0'",
		[141]: "Trailing comma is disallowed inside import(...) arguments",
		[142]: "Invalid binding in JSON import",
		[143]: "import() requires exactly one argument",
		[144]: "Cannot use new with import(...)",
		[145]: "... is not allowed in import()",
		[146]: "Expected '=>'",
		[147]: "Duplicate binding '%0'",
		[148]: "Duplicate private identifier #%0",
		[149]: "Cannot export a duplicate name '%0'",
		[152]: "Duplicate %0 for-binding",
		[150]: "Exported binding '%0' needs to refer to a top-level declared variable",
		[151]: "Unexpected private field",
		[155]: "Numeric separators are not allowed at the end of numeric literals",
		[154]: "Only one underscore is allowed as numeric separator",
		[156]: "JSX value should be either an expression or a quoted JSX text",
		[157]: "Expected corresponding JSX closing tag for %0",
		[158]: "Adjacent JSX elements must be wrapped in an enclosing tag",
		[159]: "JSX attributes must only be assigned a non-empty 'expression'",
		[160]: "'%0' has already been declared",
		[161]: "'%0' shadowed a catch clause binding",
		[162]: "Dot property must be an identifier",
		[163]: "Encountered invalid input after spread/rest argument",
		[164]: "Catch without try",
		[165]: "Finally without try",
		[166]: "Expected corresponding closing tag for JSX fragment",
		[167]: "Coalescing and logical operators used together in the same expression must be disambiguated with parentheses",
		[168]: "Invalid tagged template on optional chain",
		[169]: "Invalid optional chain from super property",
		[170]: "Invalid optional chain from new expression",
		[171]: "Cannot use \"import.meta\" outside a module",
		[172]: "Leading decorators must be attached to a class declaration",
		[173]: "An export name cannot include a lone surrogate",
		[174]: "A string literal cannot be used as an exported binding without `from`",
		[175]: "Private fields can't be accessed on super",
		[176]: "The only valid meta property for import is 'import.meta'",
		[177]: "'import.meta' must not contain escaped characters",
		[178]: "cannot use \"await\" as identifier inside an async function",
		[179]: "cannot use \"await\" in static blocks",
		[180]: "Unexpected token `}`. Did you mean `&rbrace;` or `{'}'}`?",
		[181]: "Unexpected token `>`. Did you mean `&gt;` or `{'>'}`?"
	};
	var ParseError = class extends SyntaxError {
		start;
		end;
		range;
		loc;
		description;
		constructor(start, end, type, ...params) {
			const description = errorMessages[type].replaceAll(/%(\d+)/g, (_, i) => params[i]);
			const message = "[" + start.line + ":" + start.column + "-" + end.line + ":" + end.column + "]: " + description;
			super(message);
			this.start = start.index;
			this.end = end.index;
			this.range = [start.index, end.index];
			this.loc = {
				start: {
					line: start.line,
					column: start.column
				},
				end: {
					line: end.line,
					column: end.column
				}
			};
			this.description = description;
		}
	};
	var KeywordDescTable = [
		"end of source",
		"identifier",
		"number",
		"string",
		"regular expression",
		"false",
		"true",
		"null",
		"template continuation",
		"template tail",
		"=>",
		"(",
		"{",
		".",
		"...",
		"}",
		")",
		";",
		",",
		"[",
		"]",
		":",
		"?",
		"'",
		"\"",
		"++",
		"--",
		"=",
		"<<=",
		">>=",
		">>>=",
		"**=",
		"+=",
		"-=",
		"*=",
		"/=",
		"%=",
		"^=",
		"|=",
		"&=",
		"||=",
		"&&=",
		"??=",
		"typeof",
		"delete",
		"void",
		"!",
		"~",
		"+",
		"-",
		"in",
		"instanceof",
		"*",
		"%",
		"/",
		"**",
		"&&",
		"||",
		"===",
		"!==",
		"==",
		"!=",
		"<=",
		">=",
		"<",
		">",
		"<<",
		">>",
		">>>",
		"&",
		"|",
		"^",
		"var",
		"let",
		"const",
		"break",
		"case",
		"catch",
		"class",
		"continue",
		"debugger",
		"default",
		"do",
		"else",
		"export",
		"extends",
		"finally",
		"for",
		"function",
		"if",
		"import",
		"new",
		"return",
		"super",
		"switch",
		"this",
		"throw",
		"try",
		"while",
		"with",
		"implements",
		"interface",
		"package",
		"private",
		"protected",
		"public",
		"static",
		"yield",
		"as",
		"async",
		"await",
		"constructor",
		"get",
		"set",
		"accessor",
		"from",
		"of",
		"using",
		"enum",
		"eval",
		"arguments",
		"escaped keyword",
		"escaped future reserved keyword",
		"reserved if strict",
		"#",
		"BigIntLiteral",
		"??",
		"?.",
		"WhiteSpace",
		"Illegal",
		"LineTerminator",
		"PrivateField",
		"Template",
		"@",
		"target",
		"meta",
		"LineFeed",
		"Escaped",
		"JSXText"
	];
	var descKeywordTable = /* @__PURE__ */ new Map([
		["this", 86111],
		["function", 86104],
		["if", 20569],
		["return", 20572],
		["var", 86088],
		["else", 20563],
		["for", 20567],
		["new", 86107],
		["in", 8673330],
		["typeof", 16863275],
		["while", 20578],
		["case", 20556],
		["break", 20555],
		["try", 20577],
		["catch", 20557],
		["delete", 16863276],
		["throw", 86112],
		["switch", 86110],
		["continue", 20559],
		["default", 20561],
		["instanceof", 8411187],
		["do", 20562],
		["void", 16863277],
		["finally", 20566],
		["async", 209005],
		["await", 209006],
		["class", 86094],
		["const", 86090],
		["constructor", 209007],
		["debugger", 20560],
		["export", 20564],
		["extends", 20565],
		["false", 86021],
		["from", 209011],
		["get", 209008],
		["implements", 36964],
		["import", 86106],
		["interface", 36965],
		["let", 241737],
		["null", 86023],
		["of", 471156],
		["using", 209013],
		["package", 36966],
		["private", 36967],
		["protected", 36968],
		["public", 36969],
		["set", 209009],
		["static", 36970],
		["super", 86109],
		["true", 86022],
		["with", 20579],
		["yield", 241771],
		["enum", 86134],
		["eval", 537079927],
		["as", 77932],
		["arguments", 537079928],
		["target", 209030],
		["meta", 209031],
		["accessor", 209010]
	]);
	var keywordLengths = [...descKeywordTable.keys()].map((keyword) => keyword.length);
	var minKeywordLength = Math.min(...keywordLengths);
	var maxKeywordLength = Math.max(...keywordLengths);
	function scanIdentifier(parser, context, isValidAsKeyword) {
		while (isIdPart[advanceChar(parser)]);
		parser.tokenValue = parser.source.slice(parser.tokenIndex, parser.index);
		if (parser.currentChar === 92 || parser.currentChar > 126) return scanIdentifierSlowCase(parser, context, 0, isValidAsKeyword);
		const length = parser.index - parser.tokenIndex;
		if (length < minKeywordLength || length > maxKeywordLength) return 208897;
		return descKeywordTable.get(parser.tokenValue) ?? 208897;
	}
	function scanUnicodeIdentifier(parser, context) {
		const cookedChar = scanIdentifierUnicodeEscape(parser);
		if (!isIdentifierStart(cookedChar)) parser.report(5);
		parser.tokenValue = String.fromCodePoint(cookedChar);
		return scanIdentifierSlowCase(parser, context, 1, CharTypes[cookedChar] & 4);
	}
	function scanIdentifierSlowCase(parser, context, hasEscape, isValidAsKeyword) {
		let start = parser.index;
		while (parser.index < parser.end) if (parser.currentChar === 92) {
			parser.tokenValue += parser.source.slice(start, parser.index);
			hasEscape = 1;
			const code = scanIdentifierUnicodeEscape(parser);
			if (!isIdentifierPart(code)) parser.report(5);
			isValidAsKeyword = isValidAsKeyword && CharTypes[code] & 4;
			parser.tokenValue += String.fromCodePoint(code);
			start = parser.index;
		} else {
			const merged = consumePossibleSurrogatePair(parser);
			if (merged > 0) {
				if (!isIdentifierPart(merged)) parser.report(20, String.fromCodePoint(merged));
				parser.currentChar = merged;
				parser.index++;
				parser.column++;
			} else if (!isIdentifierPart(parser.currentChar)) break;
			advanceChar(parser);
		}
		if (parser.index <= parser.end) parser.tokenValue += parser.source.slice(start, parser.index);
		const { length } = parser.tokenValue;
		if (isValidAsKeyword && length >= minKeywordLength && length <= maxKeywordLength) {
			const token = descKeywordTable.get(parser.tokenValue);
			if (token === void 0) return 208897 | (hasEscape ? -0x80000000 : 0);
			if (!hasEscape) return token;
			if (token === 209006) {
				if ((context & 2050) === 0) return token | -0x80000000;
				return -0x7fffff87;
			}
			if (context & 1) {
				if (token === 36970) return -0x7fffff86;
				if ((token & 36864) === 36864) return -0x7fffff86;
				if ((token & 20480) === 20480) {
					if (context & 262144 && (context & 8) === 0) return token | -0x80000000;
					else return -0x7fffff87;
				}
				return -0x7ffccf85;
			}
			if (context & 262144 && (context & 8) === 0 && (token & 20480) === 20480) return token | -0x80000000;
			if (token === 241771) return context & 262144 ? -0x7ffccf85 : context & 1024 ? -0x7fffff87 : token | -0x80000000;
			if (token === 209005) return -0x7ffccf85;
			if ((token & 36864) === 36864) return token | -0x7fffd000;
			return -0x7fffff87;
		}
		return 208897 | (hasEscape ? -0x80000000 : 0);
	}
	function scanPrivateIdentifier(parser) {
		let char = advanceChar(parser);
		if (char === 92) return 131;
		const merged = consumePossibleSurrogatePair(parser);
		if (merged) char = merged;
		if (!isIdentifierStart(char)) parser.report(96);
		return 131;
	}
	function scanIdentifierUnicodeEscape(parser) {
		if (parser.source.charCodeAt(parser.index + 1) !== 117) parser.report(5);
		parser.currentChar = parser.source.charCodeAt(parser.index += 2);
		parser.column += 2;
		return scanUnicodeEscape(parser);
	}
	function scanUnicodeEscape(parser) {
		let codePoint = 0;
		const char = parser.currentChar;
		if (char === 123) {
			const begin = parser.index - 2;
			while (CharTypes[advanceChar(parser)] & 64) {
				codePoint = codePoint << 4 | toHex(parser.currentChar);
				if (codePoint > 1114111) throw new ParseError({
					index: begin,
					line: parser.line,
					column: parser.column
				}, parser.currentLocation, 104);
			}
			if (parser.currentChar !== 125) throw new ParseError({
				index: begin,
				line: parser.line,
				column: parser.column
			}, parser.currentLocation, 7);
			advanceChar(parser);
			return codePoint;
		}
		if ((CharTypes[char] & 64) === 0) parser.report(7);
		const char2 = parser.source.charCodeAt(parser.index + 1);
		if ((CharTypes[char2] & 64) === 0) parser.report(7);
		const char3 = parser.source.charCodeAt(parser.index + 2);
		if ((CharTypes[char3] & 64) === 0) parser.report(7);
		const char4 = parser.source.charCodeAt(parser.index + 3);
		if ((CharTypes[char4] & 64) === 0) parser.report(7);
		codePoint = toHex(char) << 12 | toHex(char2) << 8 | toHex(char3) << 4 | toHex(char4);
		parser.currentChar = parser.source.charCodeAt(parser.index += 4);
		parser.column += 4;
		return codePoint;
	}
	function scanNumber(parser, context, kind) {
		let char = parser.currentChar;
		let value = 0;
		let digit = 9;
		let atStart = kind & 64 ? 0 : 1;
		let digits = 0;
		let allowSeparator = 0;
		if (kind & 64) {
			value = "." + scanDecimalDigitsOrSeparator(parser, char);
			char = parser.currentChar;
			if (char === 110) parser.report(12);
		} else {
			if (char === 48) {
				char = advanceChar(parser);
				if ((char | 32) === 120) {
					kind = 136;
					char = advanceChar(parser);
					while (CharTypes[char] & 4160) {
						if (char === 95) {
							if (!allowSeparator) parser.report(154);
							allowSeparator = 0;
							char = advanceChar(parser);
							continue;
						}
						allowSeparator = 1;
						value = value * 16 + toHex(char);
						digits++;
						char = advanceChar(parser);
					}
					if (digits === 0 || !allowSeparator) parser.report(digits === 0 ? 21 : 155);
				} else if ((char | 32) === 111) {
					kind = 132;
					char = advanceChar(parser);
					while (CharTypes[char] & 4128) {
						if (char === 95) {
							if (!allowSeparator) parser.report(154);
							allowSeparator = 0;
							char = advanceChar(parser);
							continue;
						}
						allowSeparator = 1;
						value = value * 8 + (char - 48);
						digits++;
						char = advanceChar(parser);
					}
					if (digits === 0 || !allowSeparator) parser.report(digits === 0 ? 0 : 155);
				} else if ((char | 32) === 98) {
					kind = 130;
					char = advanceChar(parser);
					while (CharTypes[char] & 4224) {
						if (char === 95) {
							if (!allowSeparator) parser.report(154);
							allowSeparator = 0;
							char = advanceChar(parser);
							continue;
						}
						allowSeparator = 1;
						value = value * 2 + (char - 48);
						digits++;
						char = advanceChar(parser);
					}
					if (digits === 0 || !allowSeparator) parser.report(digits === 0 ? 0 : 155);
				} else if (CharTypes[char] & 32) {
					if (context & 1) parser.report(1);
					kind = 1;
					while (CharTypes[char] & 16) {
						if (CharTypes[char] & 512) {
							kind = 32;
							atStart = 0;
							break;
						}
						value = value * 8 + (char - 48);
						char = advanceChar(parser);
					}
				} else if (CharTypes[char] & 512) {
					if (context & 1) parser.report(1);
					parser.flags |= 64;
					kind = 32;
				} else if (char === 95) parser.report(0);
			}
			if (kind & 48) {
				if (atStart) {
					while (digit >= 0 && CharTypes[char] & 4112) {
						if (char === 95) {
							char = advanceChar(parser);
							if (char === 95 || kind & 32) throw new ParseError(parser.currentLocation, {
								index: parser.index + 1,
								line: parser.line,
								column: parser.column
							}, 154);
							allowSeparator = 1;
							continue;
						}
						allowSeparator = 0;
						value = 10 * value + (char - 48);
						char = advanceChar(parser);
						--digit;
					}
					if (allowSeparator) throw new ParseError(parser.currentLocation, {
						index: parser.index + 1,
						line: parser.line,
						column: parser.column
					}, 155);
					if (digit >= 0 && !isIdentifierStart(char) && char !== 46) {
						parser.tokenValue = value;
						if (parser.options.raw) parser.tokenRaw = parser.source.slice(parser.tokenIndex, parser.index);
						return 0x8010002;
					}
				}
				value += scanDecimalDigitsOrSeparator(parser, char);
				char = parser.currentChar;
				if (char === 46) {
					if (advanceChar(parser) === 95) parser.report(0);
					kind = 64;
					value += "." + scanDecimalDigitsOrSeparator(parser, parser.currentChar);
					char = parser.currentChar;
				}
			}
		}
		const end = parser.index;
		let isBigInt = 0;
		if (char === 110 && kind & 128) {
			isBigInt = 1;
			char = advanceChar(parser);
		} else if ((char | 32) === 101) {
			char = advanceChar(parser);
			if (CharTypes[char] & 256) char = advanceChar(parser);
			const { index } = parser;
			if ((CharTypes[char] & 16) === 0) parser.report(11);
			value += parser.source.substring(end, index) + scanDecimalDigitsOrSeparator(parser, char);
			char = parser.currentChar;
		}
		if (parser.index < parser.end && CharTypes[char] & 16 || isIdentifierStart(char)) parser.report(13);
		if (isBigInt) {
			parser.tokenRaw = parser.source.slice(parser.tokenIndex, parser.index);
			parser.tokenValue = BigInt(parser.tokenRaw.slice(0, -1).replaceAll("_", ""));
			return 0x801007d;
		}
		parser.tokenValue = kind & 15 ? value : kind & 32 ? parseFloat(parser.source.substring(parser.tokenIndex, parser.index)) : +value;
		if (parser.options.raw) parser.tokenRaw = parser.source.slice(parser.tokenIndex, parser.index);
		return 0x8010002;
	}
	function scanDecimalDigitsOrSeparator(parser, char) {
		let allowSeparator = 0;
		let start = parser.index;
		let ret = "";
		while (CharTypes[char] & 4112) {
			if (char === 95) {
				const { index } = parser;
				char = advanceChar(parser);
				if (char === 95) throw new ParseError(parser.currentLocation, {
					index: parser.index + 1,
					line: parser.line,
					column: parser.column
				}, 154);
				allowSeparator = 1;
				ret += parser.source.substring(start, index);
				start = parser.index;
				continue;
			}
			allowSeparator = 0;
			char = advanceChar(parser);
		}
		if (allowSeparator) throw new ParseError(parser.currentLocation, {
			index: parser.index + 1,
			line: parser.line,
			column: parser.column
		}, 155);
		return ret + parser.source.substring(start, parser.index);
	}
	var RegexState;
	(function(RegexState) {
		RegexState[RegexState["Empty"] = 0] = "Empty";
		RegexState[RegexState["Escape"] = 1] = "Escape";
		RegexState[RegexState["Class"] = 2] = "Class";
	})(RegexState || (RegexState = {}));
	var RegexFlags;
	(function(RegexFlags) {
		RegexFlags[RegexFlags["Empty"] = 0] = "Empty";
		RegexFlags[RegexFlags["IgnoreCase"] = 1] = "IgnoreCase";
		RegexFlags[RegexFlags["Global"] = 2] = "Global";
		RegexFlags[RegexFlags["Multiline"] = 4] = "Multiline";
		RegexFlags[RegexFlags["Unicode"] = 16] = "Unicode";
		RegexFlags[RegexFlags["Sticky"] = 8] = "Sticky";
		RegexFlags[RegexFlags["DotAll"] = 32] = "DotAll";
		RegexFlags[RegexFlags["Indices"] = 64] = "Indices";
		RegexFlags[RegexFlags["UnicodeSets"] = 128] = "UnicodeSets";
	})(RegexFlags || (RegexFlags = {}));
	function scanRegularExpression(parser) {
		const bodyStart = parser.index;
		let preparseState = RegexState.Empty;
		loop: while (true) {
			const ch = parser.currentChar;
			advanceChar(parser);
			if (preparseState & RegexState.Escape) preparseState &= ~RegexState.Escape;
			else switch (ch) {
				case 47: if (!preparseState) break loop;
				else break;
				case 92:
					preparseState |= RegexState.Escape;
					break;
				case 91:
					preparseState |= RegexState.Class;
					break;
				case 93: preparseState &= RegexState.Escape;
			}
			if (ch === 13 || ch === 10 || ch === 8232 || ch === 8233) parser.report(34);
			if (parser.index >= parser.source.length) return parser.report(34);
		}
		const bodyEnd = parser.index - 1;
		let mask = RegexFlags.Empty;
		let char = parser.currentChar;
		const { index: flagStart } = parser;
		while (isIdentifierPart(char)) {
			switch (char) {
				case 103:
					if (mask & RegexFlags.Global) parser.report(36, "g");
					mask |= RegexFlags.Global;
					break;
				case 105:
					if (mask & RegexFlags.IgnoreCase) parser.report(36, "i");
					mask |= RegexFlags.IgnoreCase;
					break;
				case 109:
					if (mask & RegexFlags.Multiline) parser.report(36, "m");
					mask |= RegexFlags.Multiline;
					break;
				case 117:
					if (mask & RegexFlags.Unicode) parser.report(36, "u");
					if (mask & RegexFlags.UnicodeSets) parser.report(36, "vu");
					mask |= RegexFlags.Unicode;
					break;
				case 118:
					if (mask & RegexFlags.Unicode) parser.report(36, "uv");
					if (mask & RegexFlags.UnicodeSets) parser.report(36, "v");
					mask |= RegexFlags.UnicodeSets;
					break;
				case 121:
					if (mask & RegexFlags.Sticky) parser.report(36, "y");
					mask |= RegexFlags.Sticky;
					break;
				case 115:
					if (mask & RegexFlags.DotAll) parser.report(36, "s");
					mask |= RegexFlags.DotAll;
					break;
				case 100:
					if (mask & RegexFlags.Indices) parser.report(36, "d");
					mask |= RegexFlags.Indices;
					break;
				default: parser.report(35);
			}
			char = advanceChar(parser);
		}
		const flags = parser.source.slice(flagStart, parser.index);
		const pattern = parser.source.slice(bodyStart, bodyEnd);
		parser.tokenRegExp = {
			pattern,
			flags
		};
		if (parser.options.raw) parser.tokenRaw = parser.source.slice(parser.tokenIndex, parser.index);
		parser.tokenValue = validate(parser, pattern, flags);
		return 65540;
	}
	function validate(parser, pattern, flags) {
		try {
			return new RegExp(pattern, flags);
		} catch {
			if (!parser.options.validateRegex) return null;
			parser.report(34);
		}
	}
	function scanString(parser, context, quote) {
		const { index: start } = parser;
		let ret = "";
		let char = advanceChar(parser);
		let marker = parser.index;
		while ((CharTypes[char] & 8) === 0) {
			if (char === quote) {
				ret += parser.source.slice(marker, parser.index);
				advanceChar(parser);
				if (parser.options.raw) parser.tokenRaw = parser.source.slice(start, parser.index);
				parser.tokenValue = ret;
				return 0x8010003;
			}
			if ((char & 8) === 8 && char === 92) {
				ret += parser.source.slice(marker, parser.index);
				char = advanceChar(parser);
				if (char < 127 || char === 8232 || char === 8233) {
					const code = parseEscape(parser, context, char);
					if (code >= 0) ret += String.fromCodePoint(code);
					else handleStringError(parser, code, 0);
				} else ret += String.fromCodePoint(char);
				marker = parser.index + 1;
			} else if (char === 8232 || char === 8233) {
				parser.column = -1;
				parser.line++;
			}
			if (parser.index >= parser.end) parser.report(16);
			char = advanceChar(parser);
		}
		parser.report(16);
	}
	function parseEscape(parser, context, first, isTemplate = 0) {
		switch (first) {
			case 98: return 8;
			case 102: return 12;
			case 114: return 13;
			case 110: return 10;
			case 116: return 9;
			case 118: return 11;
			case 13: if (parser.index < parser.end) {
				const nextChar = parser.source.charCodeAt(parser.index + 1);
				if (nextChar === 10) {
					parser.index = parser.index + 1;
					parser.currentChar = nextChar;
				}
			}
			case 10:
			case 8232:
			case 8233:
				parser.column = -1;
				parser.line++;
				return -1;
			case 48:
			case 49:
			case 50:
			case 51: {
				let code = first - 48;
				let index = parser.index + 1;
				let column = parser.column + 1;
				if (index < parser.end) {
					const next = parser.source.charCodeAt(index);
					if ((CharTypes[next] & 32) === 0) {
						if (code !== 0 || CharTypes[next] & 512) {
							if (context & 1 || isTemplate) return -2;
							parser.flags |= 64;
						}
					} else if (context & 1 || isTemplate) return -2;
					else {
						parser.currentChar = next;
						code = code << 3 | next - 48;
						index++;
						column++;
						if (index < parser.end) {
							const next = parser.source.charCodeAt(index);
							if (CharTypes[next] & 32) {
								parser.currentChar = next;
								code = code << 3 | next - 48;
								index++;
								column++;
							}
						}
						parser.flags |= 64;
					}
					parser.index = index - 1;
					parser.column = column - 1;
				}
				return code;
			}
			case 52:
			case 53:
			case 54:
			case 55: {
				if (isTemplate || context & 1) return -2;
				let code = first - 48;
				const index = parser.index + 1;
				const column = parser.column + 1;
				if (index < parser.end) {
					const next = parser.source.charCodeAt(index);
					if (CharTypes[next] & 32) {
						code = code << 3 | next - 48;
						parser.currentChar = next;
						parser.index = index;
						parser.column = column;
					}
				}
				parser.flags |= 64;
				return code;
			}
			case 120: {
				const ch1 = advanceChar(parser);
				if ((CharTypes[ch1] & 64) === 0) return -4;
				const hi = toHex(ch1);
				const ch2 = advanceChar(parser);
				if ((CharTypes[ch2] & 64) === 0) return -4;
				const lo = toHex(ch2);
				return hi << 4 | lo;
			}
			case 117: {
				const ch = advanceChar(parser);
				if (parser.currentChar === 123) {
					let code = 0;
					let digits = 0;
					while ((CharTypes[advanceChar(parser)] & 64) !== 0) {
						code = code << 4 | toHex(parser.currentChar);
						if (code > 1114111) return -5;
						digits++;
					}
					if (digits === 0 || parser.currentChar < 1 || parser.currentChar !== 125) return -4;
					return code;
				} else {
					if ((CharTypes[ch] & 64) === 0) return -4;
					const ch2 = parser.source.charCodeAt(parser.index + 1);
					if ((CharTypes[ch2] & 64) === 0) return -4;
					const ch3 = parser.source.charCodeAt(parser.index + 2);
					if ((CharTypes[ch3] & 64) === 0) return -4;
					const ch4 = parser.source.charCodeAt(parser.index + 3);
					if ((CharTypes[ch4] & 64) === 0) return -4;
					parser.index += 3;
					parser.column += 3;
					parser.currentChar = parser.source.charCodeAt(parser.index);
					return toHex(ch) << 12 | toHex(ch2) << 8 | toHex(ch3) << 4 | toHex(ch4);
				}
			}
			case 56:
			case 57:
				if (isTemplate || context & 1) return -3;
				parser.flags |= 4096;
			default: return first;
		}
	}
	function handleStringError(parser, code, isTemplate) {
		switch (code) {
			case -1: return;
			case -2: parser.report(isTemplate ? 2 : 1);
			case -3: parser.report(isTemplate ? 3 : 14);
			case -4: parser.report(7);
			case -5: parser.report(104);
		}
	}
	function scanTemplate(parser, context) {
		const { index: start } = parser;
		let token = 67174409;
		let ret = "";
		let hasCarriageReturn = false;
		let char = advanceChar(parser);
		while (char !== 96) {
			if (char === 36 && parser.source.charCodeAt(parser.index + 1) === 123) {
				advanceChar(parser);
				token = 67174408;
				break;
			} else if (char === 92) {
				char = advanceChar(parser);
				if (char === 13) hasCarriageReturn = true;
				if (char > 126 && char !== 8232 && char !== 8233) ret += String.fromCodePoint(char);
				else {
					const { index, line, column } = parser;
					const code = parseEscape(parser, context | 1, char, 1);
					if (code >= 0) ret += String.fromCodePoint(code);
					else if (code !== -1 && context & 64) {
						parser.index = index;
						parser.line = line;
						parser.column = column;
						ret = null;
						char = scanBadTemplate(parser, char, () => {
							hasCarriageReturn = true;
						});
						if (char < 0) token = 67174408;
						break;
					} else handleStringError(parser, code, 1);
				}
			} else if (parser.index < parser.end) {
				if (char === 13) hasCarriageReturn = true;
				if (char === 13 && parser.source.charCodeAt(parser.index + 1) === 10) parser.currentChar = parser.source.charCodeAt(++parser.index);
				if (char === 13) char = 10;
				if ((char & 83) < 3 && char === 10 || (char ^ 8232) <= 1) {
					parser.column = -1;
					parser.line++;
				}
				ret += String.fromCodePoint(char);
			}
			if (parser.index >= parser.end) parser.report(17);
			char = advanceChar(parser);
		}
		advanceChar(parser);
		parser.tokenValue = ret;
		const tokenRaw = parser.source.slice(start + 1, parser.index - (token === 67174409 ? 1 : 2));
		parser.tokenRaw = hasCarriageReturn ? tokenRaw.replaceAll(/\r\n?/g, "\n") : tokenRaw;
		return token;
	}
	function scanBadTemplate(parser, ch, onCarriageReturn) {
		while (ch !== 96) {
			switch (ch) {
				case 13:
					onCarriageReturn();
					break;
				case 36: {
					const index = parser.index + 1;
					if (index < parser.end && parser.source.charCodeAt(index) === 123) {
						parser.index = index;
						parser.column++;
						return -ch;
					}
					break;
				}
				case 10:
				case 8232:
				case 8233:
					parser.column = -1;
					parser.line++;
			}
			if (parser.index >= parser.end) parser.report(17);
			ch = advanceChar(parser);
		}
		return ch;
	}
	function scanTemplateTail(parser, context) {
		if (parser.index >= parser.end) parser.report(0);
		parser.index--;
		parser.column--;
		return scanTemplate(parser, context);
	}
	var TokenLookup = [
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		128,
		136,
		128,
		128,
		130,
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		129,
		128,
		16842798,
		0x8010003,
		131,
		208897,
		8391477,
		8390213,
		0x8010003,
		67174411,
		16,
		8391476,
		25233968,
		18,
		25233969,
		67108877,
		8457014,
		0x8010002,
		0x8010002,
		0x8010002,
		0x8010002,
		0x8010002,
		0x8010002,
		0x8010002,
		0x8010002,
		0x8010002,
		0x8010002,
		21,
		0x40100011,
		8456256,
		0x4040001b,
		8390721,
		22,
		133,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		208897,
		69271571,
		137,
		20,
		8389959,
		208897,
		132,
		4096,
		4096,
		4096,
		4096,
		4096,
		4096,
		4096,
		208897,
		4096,
		208897,
		208897,
		4096,
		208897,
		4096,
		208897,
		4096,
		208897,
		4096,
		4096,
		4096,
		208897,
		4096,
		4096,
		208897,
		4096,
		4096,
		2162700,
		8389702,
		0x4010000f,
		16842799,
		129
	];
	function nextToken(parser, context) {
		parser.flags = (parser.flags | 1) ^ 1;
		parser.startIndex = parser.index;
		parser.startColumn = parser.column;
		parser.startLine = parser.line;
		parser.setToken(scanSingleToken(parser, context, 0));
	}
	function scanSingleToken(parser, context, state) {
		const isStartOfLine = parser.index === 0;
		const { source } = parser;
		while (parser.index < parser.end) {
			parser.tokenIndex = parser.index;
			parser.tokenColumn = parser.column;
			parser.tokenLine = parser.line;
			let char = parser.currentChar;
			if (char <= 126) {
				const token = TokenLookup[char];
				switch (token) {
					case 67174411:
					case 16:
					case 2162700:
					case 0x4010000f:
					case 69271571:
					case 20:
					case 21:
					case 0x40100011:
					case 18:
					case 16842799:
					case 133:
					case 129:
						advanceChar(parser);
						return token;
					case 208897: return scanIdentifier(parser, context, 0);
					case 4096: return scanIdentifier(parser, context, 1);
					case 0x8010002: return scanNumber(parser, context, 144);
					case 0x8010003: return scanString(parser, context, char);
					case 132: return scanTemplate(parser, context);
					case 137: return scanUnicodeIdentifier(parser, context);
					case 131: return scanPrivateIdentifier(parser);
					case 128:
						advanceChar(parser);
						break;
					case 130:
						state |= 5;
						scanNewLine(parser);
						break;
					case 136:
						consumeLineFeed(parser, state);
						state = state & -5 | 1;
						break;
					case 8456256: {
						const ch = advanceChar(parser);
						if (parser.index < parser.end) {
							if (ch === 60) {
								if (parser.index < parser.end && advanceChar(parser) === 61) {
									advanceChar(parser);
									return 4194332;
								}
								return 8390978;
							} else if (ch === 61) {
								advanceChar(parser);
								return 8390718;
							}
							if (ch === 33) {
								const index = parser.index + 1;
								if (index + 1 < parser.end && source.charCodeAt(index) === 45 && source.charCodeAt(index + 1) == 45) {
									parser.column += 3;
									parser.currentChar = source.charCodeAt(parser.index += 3);
									state = skipSingleHTMLComment(parser, source, state, context, 2, parser.tokenStart);
									continue;
								}
								return 8456256;
							}
						}
						return 8456256;
					}
					case 0x4040001b: {
						advanceChar(parser);
						const ch = parser.currentChar;
						if (ch === 61) {
							if (advanceChar(parser) === 61) {
								advanceChar(parser);
								return 8390458;
							}
							return 8390460;
						}
						if (ch === 62) {
							advanceChar(parser);
							return 10;
						}
						return 0x4040001b;
					}
					case 16842798:
						if (advanceChar(parser) !== 61) return 16842798;
						if (advanceChar(parser) !== 61) return 8390461;
						advanceChar(parser);
						return 8390459;
					case 8391477:
						if (advanceChar(parser) !== 61) return 8391477;
						advanceChar(parser);
						return 4194340;
					case 8391476: {
						advanceChar(parser);
						if (parser.index >= parser.end) return 8391476;
						const ch = parser.currentChar;
						if (ch === 61) {
							advanceChar(parser);
							return 4194338;
						}
						if (ch !== 42) return 8391476;
						if (advanceChar(parser) !== 61) return 8391735;
						advanceChar(parser);
						return 4194335;
					}
					case 8389959:
						if (advanceChar(parser) !== 61) return 8389959;
						advanceChar(parser);
						return 4194341;
					case 25233968: {
						advanceChar(parser);
						const ch = parser.currentChar;
						if (ch === 43) {
							advanceChar(parser);
							return 33619993;
						}
						if (ch === 61) {
							advanceChar(parser);
							return 4194336;
						}
						return 25233968;
					}
					case 25233969: {
						advanceChar(parser);
						const ch = parser.currentChar;
						if (ch === 45) {
							advanceChar(parser);
							if ((state & 1 || isStartOfLine) && parser.currentChar === 62) {
								if (!parser.options.webcompat) parser.report(114);
								advanceChar(parser);
								state = skipSingleHTMLComment(parser, source, state, context, 3, parser.tokenStart);
								continue;
							}
							return 33619994;
						}
						if (ch === 61) {
							advanceChar(parser);
							return 4194337;
						}
						return 25233969;
					}
					case 8457014:
						advanceChar(parser);
						if (parser.index < parser.end) {
							const ch = parser.currentChar;
							if (ch === 47) {
								advanceChar(parser);
								state = skipSingleLineComment(parser, source, state, 0, parser.tokenStart);
								continue;
							}
							if (ch === 42) {
								advanceChar(parser);
								state = skipMultiLineComment(parser, source, state);
								continue;
							}
							if (context & 32) return scanRegularExpression(parser);
							if (ch === 61) {
								advanceChar(parser);
								return 4259875;
							}
						}
						return 8457014;
					case 67108877: {
						const next = advanceChar(parser);
						if (next >= 48 && next <= 57) return scanNumber(parser, context, 80);
						if (next === 46) {
							const index = parser.index + 1;
							if (index < parser.end && source.charCodeAt(index) === 46) {
								parser.column += 2;
								parser.currentChar = source.charCodeAt(parser.index += 2);
								return 14;
							}
						}
						return 67108877;
					}
					case 8389702: {
						advanceChar(parser);
						const ch = parser.currentChar;
						if (ch === 124) {
							advanceChar(parser);
							if (parser.currentChar === 61) {
								advanceChar(parser);
								return 4718632;
							}
							return 8913465;
						}
						if (ch === 61) {
							advanceChar(parser);
							return 4194342;
						}
						return 8389702;
					}
					case 8390721: {
						advanceChar(parser);
						if (context & 1048576) return 8390721;
						const ch = parser.currentChar;
						if (ch === 61) {
							advanceChar(parser);
							return 8390719;
						}
						if (ch !== 62) return 8390721;
						advanceChar(parser);
						if (parser.index < parser.end) {
							const ch = parser.currentChar;
							if (ch === 62) {
								if (advanceChar(parser) === 61) {
									advanceChar(parser);
									return 4194334;
								}
								return 8390980;
							}
							if (ch === 61) {
								advanceChar(parser);
								return 4194333;
							}
						}
						return 8390979;
					}
					case 8390213: {
						advanceChar(parser);
						const ch = parser.currentChar;
						if (ch === 38) {
							advanceChar(parser);
							if (parser.currentChar === 61) {
								advanceChar(parser);
								return 4718633;
							}
							return 8913720;
						}
						if (ch === 61) {
							advanceChar(parser);
							return 4194343;
						}
						return 8390213;
					}
					case 22: {
						let ch = advanceChar(parser);
						if (ch === 63) {
							advanceChar(parser);
							if (parser.currentChar === 61) {
								advanceChar(parser);
								return 4718634;
							}
							return 276824446;
						}
						if (ch === 46) {
							const index = parser.index + 1;
							if (index < parser.end) {
								ch = source.charCodeAt(index);
								if (!(ch >= 48 && ch <= 57)) {
									advanceChar(parser);
									return 67108991;
								}
							}
						}
						return 22;
					}
				}
			} else {
				if ((char ^ 8232) <= 1) {
					state = state & -5 | 1;
					scanNewLine(parser);
					continue;
				}
				const merged = consumePossibleSurrogatePair(parser);
				if (merged > 0) char = merged;
				if (isIDStart(char)) {
					parser.tokenValue = "";
					return scanIdentifierSlowCase(parser, context, 0, 0);
				}
				if (isExoticECMAScriptWhitespace(char)) {
					advanceChar(parser);
					continue;
				}
				parser.report(20, String.fromCodePoint(char));
			}
		}
		return 1048576;
	}
	function matchOrInsertSemicolon(parser, context) {
		if ((parser.flags & 1) === 0 && (parser.getToken() & 1048576) !== 1048576) parser.report(30, KeywordDescTable[parser.getToken() & 255]);
		if (!consumeOpt(parser, context, 0x40100011)) parser.options.onInsertedSemicolon?.(parser.startIndex);
	}
	function isValidStrictMode(parser, index, tokenIndex, tokenValue) {
		if (index - tokenIndex < 13 && tokenValue === "use strict") {
			if ((parser.getToken() & 1048576) === 1048576 || parser.flags & 1) return 1;
		}
		return 0;
	}
	function optionalBit(parser, context, t) {
		if (parser.getToken() !== t) return 0;
		nextToken(parser, context);
		return 1;
	}
	function consumeOpt(parser, context, t) {
		if (parser.getToken() !== t) return false;
		nextToken(parser, context);
		return true;
	}
	function consume(parser, context, t) {
		if (parser.getToken() !== t) parser.report(25, KeywordDescTable[t & 255]);
		nextToken(parser, context);
	}
	function reinterpretToPattern(parser, node) {
		const rewritten = node;
		switch (node.type) {
			case "ArrayExpression": {
				rewritten.type = "ArrayPattern";
				const { elements } = node;
				for (let i = 0, n = elements.length; i < n; ++i) {
					const element = elements[i];
					if (element) reinterpretToPattern(parser, element);
				}
				return;
			}
			case "ObjectExpression": {
				rewritten.type = "ObjectPattern";
				const { properties } = node;
				for (let i = 0, n = properties.length; i < n; ++i) reinterpretToPattern(parser, properties[i]);
				return;
			}
			case "AssignmentExpression":
				rewritten.type = "AssignmentPattern";
				if (node.operator !== "=") parser.report(71);
				delete rewritten.operator;
				reinterpretToPattern(parser, node.left);
				return;
			case "Property":
				reinterpretToPattern(parser, node.value);
				return;
			case "SpreadElement":
				rewritten.type = "RestElement";
				reinterpretToPattern(parser, node.argument);
		}
	}
	function validateBindingIdentifier(parser, context, kind, t, skipEvalArgCheck) {
		if (context & 1) {
			if ((t & 36864) === 36864) parser.report(120);
			if (!skipEvalArgCheck && (t & 537079808) === 537079808) parser.report(121);
		}
		if ((t & 20480) === 20480 || t === -0x7fffff87) parser.report(102);
		if (kind & 24 && (t & 255) === 73) parser.report(100);
		if (context & 2050 && t === 209006) parser.report(112);
		if (context & 1025 && t === 241771) parser.report(97, "yield");
	}
	function validateFunctionName(parser, context, t) {
		if (context & 1) {
			if ((t & 36864) === 36864) parser.report(120);
			if ((t & 537079808) === 537079808) parser.report(121);
			if (t === -0x7fffff86) parser.report(95);
			if (t === -0x7fffff87) parser.report(95);
		}
		if ((t & 20480) === 20480) parser.report(102);
		if (context & 2050 && t === 209006) parser.report(112);
		if (context & 1025 && t === 241771) parser.report(97, "yield");
	}
	function isStrictReservedWord(parser, context, t) {
		if ((t & 255) === 110) {
			if (context & 2050) parser.report(112);
			if ((parser.destructible & 128) === 0) parser.firstAwaitLocation ??= {
				start: parser.tokenStart,
				end: parser.currentLocation
			};
			parser.destructible |= 128;
		}
		if (t === 241771 && context & 1024) parser.report(97, "yield");
		return (t & 20480) === 20480 || (t & 36864) === 36864 || t == -0x7fffff86;
	}
	function isPropertyWithPrivateFieldKey(expr) {
		return expr.type === "MemberExpression" && expr.property.type === "PrivateIdentifier";
	}
	function isValidLabel(parser, labels, name, isIterationStatement) {
		let isIterationLabelSet = 0;
		while (labels) {
			if (labels.names?.has(name)) {
				if (isIterationStatement && !isIterationLabelSet) parser.report(139, name);
				return 1;
			}
			isIterationLabelSet = labels.loop ? 1 : 0;
			labels = labels.parent;
		}
		return 0;
	}
	function validateAndDeclareLabel(parser, labels, name) {
		let set = labels;
		while (set) {
			if (set.names?.has(name)) parser.report(138, name);
			set = set.parent;
		}
		(labels.names ??= /* @__PURE__ */ new Set()).add(name);
	}
	function isEqualTagName(elementName) {
		switch (elementName.type) {
			case "JSXIdentifier": return elementName.name;
			case "JSXNamespacedName": return isEqualTagName(elementName.namespace) + ":" + elementName.name.name;
			case "JSXMemberExpression": return isEqualTagName(elementName.object) + "." + isEqualTagName(elementName.property);
		}
	}
	function isValidIdentifier(context, t) {
		if (context & 1025) {
			if (context & 2 && t === 209006) return false;
			if (context & 1024 && t === 241771) return false;
			return (t & 12288) === 12288;
		}
		return (t & 12288) === 12288 || (t & 36864) === 36864;
	}
	function classifyIdentifier(parser, context, t) {
		if ((t & 537079808) === 537079808) {
			if (context & 1) parser.report(121);
			parser.flags |= 512;
		}
		if (!isValidIdentifier(context, t)) parser.report(0);
	}
	var entities = new Map(Object.entries({
		quot: "\"",
		amp: "&",
		apos: "'",
		lt: "<",
		gt: ">",
		nbsp: "\xA0",
		iexcl: "¡",
		cent: "¢",
		pound: "£",
		curren: "¤",
		yen: "¥",
		brvbar: "¦",
		sect: "§",
		uml: "¨",
		copy: "©",
		ordf: "ª",
		laquo: "«",
		not: "¬",
		shy: "­",
		reg: "®",
		macr: "¯",
		deg: "°",
		plusmn: "±",
		sup2: "²",
		sup3: "³",
		acute: "´",
		micro: "µ",
		para: "¶",
		middot: "·",
		cedil: "¸",
		sup1: "¹",
		ordm: "º",
		raquo: "»",
		frac14: "¼",
		frac12: "½",
		frac34: "¾",
		iquest: "¿",
		Agrave: "À",
		Aacute: "Á",
		Acirc: "Â",
		Atilde: "Ã",
		Auml: "Ä",
		Aring: "Å",
		AElig: "Æ",
		Ccedil: "Ç",
		Egrave: "È",
		Eacute: "É",
		Ecirc: "Ê",
		Euml: "Ë",
		Igrave: "Ì",
		Iacute: "Í",
		Icirc: "Î",
		Iuml: "Ï",
		ETH: "Ð",
		Ntilde: "Ñ",
		Ograve: "Ò",
		Oacute: "Ó",
		Ocirc: "Ô",
		Otilde: "Õ",
		Ouml: "Ö",
		times: "×",
		Oslash: "Ø",
		Ugrave: "Ù",
		Uacute: "Ú",
		Ucirc: "Û",
		Uuml: "Ü",
		Yacute: "Ý",
		THORN: "Þ",
		szlig: "ß",
		agrave: "à",
		aacute: "á",
		acirc: "â",
		atilde: "ã",
		auml: "ä",
		aring: "å",
		aelig: "æ",
		ccedil: "ç",
		egrave: "è",
		eacute: "é",
		ecirc: "ê",
		euml: "ë",
		igrave: "ì",
		iacute: "í",
		icirc: "î",
		iuml: "ï",
		eth: "ð",
		ntilde: "ñ",
		ograve: "ò",
		oacute: "ó",
		ocirc: "ô",
		otilde: "õ",
		ouml: "ö",
		divide: "÷",
		oslash: "ø",
		ugrave: "ù",
		uacute: "ú",
		ucirc: "û",
		uuml: "ü",
		yacute: "ý",
		thorn: "þ",
		yuml: "ÿ",
		OElig: "Œ",
		oelig: "œ",
		Scaron: "Š",
		scaron: "š",
		Yuml: "Ÿ",
		fnof: "ƒ",
		circ: "ˆ",
		tilde: "˜",
		Alpha: "Α",
		Beta: "Β",
		Gamma: "Γ",
		Delta: "Δ",
		Epsilon: "Ε",
		Zeta: "Ζ",
		Eta: "Η",
		Theta: "Θ",
		Iota: "Ι",
		Kappa: "Κ",
		Lambda: "Λ",
		Mu: "Μ",
		Nu: "Ν",
		Xi: "Ξ",
		Omicron: "Ο",
		Pi: "Π",
		Rho: "Ρ",
		Sigma: "Σ",
		Tau: "Τ",
		Upsilon: "Υ",
		Phi: "Φ",
		Chi: "Χ",
		Psi: "Ψ",
		Omega: "Ω",
		alpha: "α",
		beta: "β",
		gamma: "γ",
		delta: "δ",
		epsilon: "ε",
		zeta: "ζ",
		eta: "η",
		theta: "θ",
		iota: "ι",
		kappa: "κ",
		lambda: "λ",
		mu: "μ",
		nu: "ν",
		xi: "ξ",
		omicron: "ο",
		pi: "π",
		rho: "ρ",
		sigmaf: "ς",
		sigma: "σ",
		tau: "τ",
		upsilon: "υ",
		phi: "φ",
		chi: "χ",
		psi: "ψ",
		omega: "ω",
		thetasym: "ϑ",
		upsih: "ϒ",
		piv: "ϖ",
		ensp: " ",
		emsp: " ",
		thinsp: " ",
		zwnj: "‌",
		zwj: "‍",
		lrm: "‎",
		rlm: "‏",
		ndash: "–",
		mdash: "—",
		lsquo: "‘",
		rsquo: "’",
		sbquo: "‚",
		ldquo: "“",
		rdquo: "”",
		bdquo: "„",
		dagger: "†",
		Dagger: "‡",
		bull: "•",
		hellip: "…",
		permil: "‰",
		prime: "′",
		Prime: "″",
		lsaquo: "‹",
		rsaquo: "›",
		oline: "‾",
		frasl: "⁄",
		euro: "€",
		image: "ℑ",
		weierp: "℘",
		real: "ℜ",
		trade: "™",
		alefsym: "ℵ",
		larr: "←",
		uarr: "↑",
		rarr: "→",
		darr: "↓",
		harr: "↔",
		crarr: "↵",
		lArr: "⇐",
		uArr: "⇑",
		rArr: "⇒",
		dArr: "⇓",
		hArr: "⇔",
		forall: "∀",
		part: "∂",
		exist: "∃",
		empty: "∅",
		nabla: "∇",
		isin: "∈",
		notin: "∉",
		ni: "∋",
		prod: "∏",
		sum: "∑",
		minus: "−",
		lowast: "∗",
		radic: "√",
		prop: "∝",
		infin: "∞",
		ang: "∠",
		and: "∧",
		or: "∨",
		cap: "∩",
		cup: "∪",
		int: "∫",
		there4: "∴",
		sim: "∼",
		cong: "≅",
		asymp: "≈",
		ne: "≠",
		equiv: "≡",
		le: "≤",
		ge: "≥",
		sub: "⊂",
		sup: "⊃",
		nsub: "⊄",
		sube: "⊆",
		supe: "⊇",
		oplus: "⊕",
		otimes: "⊗",
		perp: "⊥",
		sdot: "⋅",
		lceil: "⌈",
		rceil: "⌉",
		lfloor: "⌊",
		rfloor: "⌋",
		lang: "〈",
		rang: "〉",
		loz: "◊",
		spades: "♠",
		clubs: "♣",
		hearts: "♥",
		diams: "♦"
	}));
	function decodeHTMLStrict(text) {
		return text.replaceAll(/&(?:[\da-zA-Z]+|#x[\da-fA-F]+|#\d+);/g, (key) => {
			if (key.charAt(1) === "#") {
				const codePoint = key.charAt(2) === "x" ? parseInt(key.slice(3), 16) : parseInt(key.slice(2), 10);
				return codePoint > 1114111 ? key : String.fromCodePoint(codePoint);
			}
			return entities.get(key.slice(1, -1)) ?? key;
		});
	}
	function scanJSXAttributeValue(parser, context) {
		parser.startIndex = parser.tokenIndex = parser.index;
		parser.startColumn = parser.tokenColumn = parser.column;
		parser.startLine = parser.tokenLine = parser.line;
		parser.setToken(CharTypes[parser.currentChar] & 8192 ? scanJSXString(parser) : scanSingleToken(parser, context, 0));
		return parser.getToken();
	}
	function scanJSXString(parser) {
		const quote = parser.currentChar;
		let char = advanceChar(parser);
		const start = parser.index;
		while (char !== quote) {
			if (parser.index >= parser.end) parser.report(16);
			if (char === 13) {
				if (parser.source.charCodeAt(parser.index + 1) === 10) advanceChar(parser);
				parser.column = -1;
				parser.line++;
			} else if (char === 10 || char === 8232 || char === 8233) {
				parser.column = -1;
				parser.line++;
			}
			char = advanceChar(parser);
		}
		if (char !== quote) parser.report(16);
		parser.tokenValue = decodeHTMLStrict(parser.source.slice(start, parser.index));
		advanceChar(parser);
		if (parser.options.raw) parser.tokenRaw = parser.source.slice(parser.tokenIndex, parser.index);
		return 0x8010003;
	}
	function nextJSXToken(parser) {
		parser.startIndex = parser.tokenIndex = parser.index;
		parser.startColumn = parser.tokenColumn = parser.column;
		parser.startLine = parser.tokenLine = parser.line;
		if (parser.index >= parser.end) {
			parser.setToken(1048576);
			return;
		}
		if (parser.currentChar === 60) {
			advanceChar(parser);
			parser.setToken(8456256);
			return;
		}
		if (parser.currentChar === 123) {
			advanceChar(parser);
			parser.setToken(2162700);
			return;
		}
		if (parser.currentChar === 125) parser.report(180);
		if (parser.currentChar === 62) parser.report(181);
		let state = 0;
		let hasCarriageReturn = false;
		while (parser.index < parser.end) {
			const char = parser.source.charCodeAt(parser.index);
			if (char === 13) {
				state |= 5;
				hasCarriageReturn = true;
				scanNewLine(parser);
			} else if (char === 10) {
				consumeLineFeed(parser, state);
				state = state & -5 | 1;
			} else if (char === 8232 || char === 8233) {
				parser.flags |= 1;
				parser.currentChar = parser.source.charCodeAt(++parser.index);
				parser.column = 0;
				parser.line++;
				state = state & -5 | 1;
			} else advanceChar(parser);
			if (CharTypes[parser.currentChar] & 16384) break;
		}
		if (parser.tokenIndex === parser.index) parser.report(0);
		const sourceSlice = parser.source.slice(parser.tokenIndex, parser.index);
		const raw = hasCarriageReturn ? sourceSlice.replaceAll("\r\n", "\n") : sourceSlice;
		if (parser.options.raw) parser.tokenRaw = raw;
		parser.tokenValue = decodeHTMLStrict(raw);
		parser.setToken(138);
	}
	function rescanJSXIdentifier(parser) {
		if (parser.getToken() & 143360) {
			const { index } = parser;
			let char = parser.currentChar;
			while (CharTypes[char] & 32770) char = advanceChar(parser);
			parser.tokenValue += parser.source.slice(index, parser.index);
			parser.setToken(208897, true);
		}
		return parser.getToken();
	}
	var nextFeatures = 7;
	function normalizeRanges(ranges) {
		if (!ranges) return void 0;
		if (ranges === true) return {
			start: true,
			end: true,
			range: true
		};
		return {
			start: ranges.start ?? false,
			end: ranges.end ?? false,
			range: ranges.range ?? false
		};
	}
	function normalizeOptions(rawOptions) {
		let { features, next, ranges, module, sourceType, globalReturn, ...restOptions } = {
			validateRegex: true,
			features: 0,
			...rawOptions
		};
		if (next) features |= nextFeatures;
		ranges = normalizeRanges(ranges);
		if (module && !sourceType) sourceType = "module";
		if (globalReturn && (!sourceType || sourceType === "script")) sourceType = "commonjs";
		return {
			...restOptions,
			ranges,
			features,
			sourceType
		};
	}
	var PrivateScope = class {
		parser;
		parent;
		refs = Object.create(null);
		privateIdentifiers = /* @__PURE__ */ new Map();
		constructor(parser, parent) {
			this.parser = parser;
			this.parent = parent;
		}
		addPrivateIdentifier(name, kind) {
			const { privateIdentifiers } = this;
			let focusKind = kind & 800;
			if (!(focusKind & 768)) focusKind |= 768;
			const value = privateIdentifiers.get(name);
			if (this.hasPrivateIdentifier(name) && ((value & 32) !== (focusKind & 32) || value & focusKind & 768)) this.parser.report(148, name);
			privateIdentifiers.set(name, this.hasPrivateIdentifier(name) ? value | focusKind : focusKind);
		}
		addPrivateIdentifierRef(name) {
			this.refs[name] ??= [];
			this.refs[name].push(this.parser.tokenStart);
		}
		isPrivateIdentifierDefined(name) {
			return this.hasPrivateIdentifier(name) || Boolean(this.parent?.isPrivateIdentifierDefined(name));
		}
		validatePrivateIdentifierRefs() {
			for (const name in this.refs) if (!this.isPrivateIdentifierDefined(name)) {
				const { index, line, column } = this.refs[name][0];
				throw new ParseError({
					index,
					line,
					column
				}, {
					index: index + name.length,
					line,
					column: column + name.length
				}, 4, name);
			}
		}
		hasPrivateIdentifier(name) {
			return this.privateIdentifiers.has(name);
		}
	};
	var Scope = class Scope {
		parser;
		type;
		parent;
		scopeError;
		variableBindings = /* @__PURE__ */ new Map();
		constructor(parser, type = 2, parent) {
			this.parser = parser;
			this.type = type;
			this.parent = parent;
		}
		createChildScope(type) {
			return new Scope(this.parser, type, this);
		}
		addVarOrBlock(context, name, kind, tokenStart, tokenEnd, origin) {
			if (kind & 4) this.addVarName(context, name, kind, tokenStart, tokenEnd);
			else this.addBlockName(context, name, kind, tokenStart, tokenEnd, origin);
			if (origin & 64) this.parser.declareUnboundVariable(name);
		}
		addVarName(context, name, kind, tokenStart, tokenEnd) {
			const { parser } = this;
			let currentScope = this;
			while (currentScope && (currentScope.type & 128) === 0) {
				const { variableBindings } = currentScope;
				const value = variableBindings.get(name);
				if (value && value & 248) {
					if (parser.options.webcompat && (context & 1) === 0 && (kind & 128 && value & 68 || value & 128 && kind & 68));
					else throw new ParseError(tokenStart, tokenEnd, 147, name);
				}
				if (currentScope === this) {
					if (value && value & 1 && kind & 1) currentScope.recordScopeError(147, tokenStart, tokenEnd, name);
				}
				if (value && (value & 256 || value & 512 && !parser.options.webcompat)) throw new ParseError(tokenStart, tokenEnd, 147, name);
				currentScope.variableBindings.set(name, kind);
				currentScope = currentScope.parent;
			}
		}
		hasVariable(name) {
			return this.variableBindings.has(name);
		}
		addBlockName(context, name, kind, tokenStart, tokenEnd, origin = 0) {
			const { parser } = this;
			const value = this.variableBindings.get(name);
			if (value && (value & 2) === 0) {
				if (kind & 1) this.recordScopeError(147, tokenStart, tokenEnd, name);
				else if (parser.options.webcompat && (context & 1) === 0 && origin & 2 && value === 64 && kind === 64);
				else throw new ParseError(tokenStart, tokenEnd, 147, name);
			}
			if (this.type & 64 && this.parent?.hasVariable(name) && (this.parent.variableBindings.get(name) & 2) === 0) throw new ParseError(tokenStart, tokenEnd, 147, name);
			if (this.type & 512 && value && (value & 2) === 0) {
				if (kind & 1) this.recordScopeError(147, tokenStart, tokenEnd, name);
			}
			if (this.type & 32) {
				if (this.parent.variableBindings.get(name) & 768) throw new ParseError(tokenStart, tokenEnd, 161, name);
			}
			this.variableBindings.set(name, kind);
		}
		recordScopeError(type, tokenStart, tokenEnd, ...params) {
			this.scopeError ??= {
				type,
				params,
				start: tokenStart,
				end: tokenEnd
			};
		}
		reportScopeError() {
			const { scopeError } = this;
			if (!scopeError) return;
			throw new ParseError(scopeError.start, scopeError.end, scopeError.type, ...scopeError.params);
		}
	};
	function createArrowHeadParsingScope(parser, context, value, tokenStart, tokenEnd) {
		const scope = parser.createScope().createChildScope(512);
		scope.addBlockName(context, value, 1, tokenStart, tokenEnd);
		return scope;
	}
	var Parser = class {
		source;
		lastOnToken = null;
		options;
		token = 1048576;
		flags = 0;
		features = 0;
		index = 0;
		line = 1;
		column = 0;
		startIndex = 0;
		end = 0;
		tokenIndex = 0;
		startColumn = 0;
		tokenColumn = 0;
		tokenLine = 1;
		startLine = 1;
		tokenValue = "";
		tokenRaw = "";
		tokenRegExp = void 0;
		currentChar = 0;
		exportedNames = /* @__PURE__ */ new Set();
		exportedBindings = /* @__PURE__ */ new Set();
		assignable = 0;
		destructible = 0;
		strictReservedRange = null;
		firstAwaitLocation = null;
		firstYieldLocation = null;
		leadingDecorators = { decorators: [] };
		constructor(source, rawOptions = {}) {
			this.source = source;
			this.end = source.length;
			this.currentChar = source.charCodeAt(0);
			this.options = normalizeOptions(rawOptions);
			this.features = this.options.features;
			if (Array.isArray(this.options.onComment)) this.options.onComment = pushComment(this.options.onComment, this.options);
			if (Array.isArray(this.options.onToken)) this.options.onToken = pushToken(this.options.onToken, this.options);
		}
		getToken() {
			return this.token;
		}
		setToken(value, replaceLast = false) {
			this.token = value;
			const { onToken } = this.options;
			if (onToken) {
				if (value !== 1048576) {
					const loc = {
						start: {
							line: this.tokenLine,
							column: this.tokenColumn
						},
						end: {
							line: this.line,
							column: this.column
						}
					};
					if (!replaceLast && this.lastOnToken) onToken(...this.lastOnToken);
					this.lastOnToken = [
						convertTokenType(value),
						this.tokenIndex,
						this.index,
						loc
					];
				} else if (this.lastOnToken) {
					onToken(...this.lastOnToken);
					this.lastOnToken = null;
				}
			}
			return value;
		}
		get tokenStart() {
			return {
				index: this.tokenIndex,
				line: this.tokenLine,
				column: this.tokenColumn
			};
		}
		get startPosition() {
			return {
				index: this.startIndex,
				line: this.startLine,
				column: this.startColumn
			};
		}
		get currentLocation() {
			return {
				index: this.index,
				line: this.line,
				column: this.column
			};
		}
		finishNode(node, start, end) {
			const { ranges } = this.options;
			if (ranges) {
				const endIndex = end ? end.index : this.startIndex;
				if (ranges.start) node.start = start.index;
				if (ranges.end) node.end = endIndex;
				if (ranges.range) node.range = [start.index, endIndex];
			}
			if (this.options.loc) {
				node.loc = {
					start: {
						line: start.line,
						column: start.column
					},
					end: end ? {
						line: end.line,
						column: end.column
					} : {
						line: this.startLine,
						column: this.startColumn
					}
				};
				if (this.options.source) node.loc.source = this.options.source;
			}
			return node;
		}
		addBindingToExports(name) {
			this.exportedBindings.add(name);
		}
		declareUnboundVariable(name) {
			const { exportedNames } = this;
			if (exportedNames.has(name)) this.report(149, name);
			exportedNames.add(name);
		}
		report(type, ...params) {
			throw new ParseError(this.tokenStart, this.currentLocation, type, ...params);
		}
		createScopeIfLexical(type, parent) {
			if (this.options.lexical) return this.createScope(type, parent);
		}
		createScope(type, parent) {
			return new Scope(this, type, parent);
		}
		createPrivateScopeIfLexical(parent) {
			if (this.options.lexical) return new PrivateScope(this, parent);
		}
		cloneIdentifier(original) {
			return structuredClone(original);
		}
		cloneStringLiteral(original) {
			return structuredClone(original);
		}
	};
	function pushComment(comments, options) {
		return function(type, value, start, end, loc) {
			const comment = {
				type,
				value
			};
			const { ranges } = options;
			if (ranges) {
				if (ranges.start) comment.start = start;
				if (ranges.end) comment.end = end;
				if (ranges.range) comment.range = [start, end];
			}
			if (options.loc) comment.loc = loc;
			comments.push(comment);
		};
	}
	function pushToken(tokens, options) {
		return function(type, start, end, loc) {
			const token = { token: type };
			const { ranges } = options;
			if (ranges) {
				if (ranges.start) token.start = start;
				if (ranges.end) token.end = end;
				if (ranges.range) token.range = [start, end];
			}
			if (options.loc) token.loc = loc;
			tokens.push(token);
		};
	}
	function parseSource(source, rawOptions = {}, context = 0) {
		const parser = new Parser(source, rawOptions);
		if (parser.options.sourceType === "module") context |= 3;
		if (parser.options.sourceType === "commonjs") context |= 69632;
		if (parser.options.impliedStrict) context |= 1;
		skipHashBang(parser);
		const scope = parser.createScopeIfLexical();
		let body;
		let sourceType = "script";
		if (context & 2) {
			sourceType = "module";
			body = parseModuleItemList(parser, context | 8, scope);
			if (scope) {
				for (const name of parser.exportedBindings) if (!scope.hasVariable(name)) parser.report(150, name);
			}
		} else body = parseStatementList(parser, context | 8, scope);
		return parser.finishNode({
			type: "Program",
			sourceType,
			body
		}, {
			index: 0,
			line: 1,
			column: 0
		}, parser.currentLocation);
	}
	function parseStatementList(parser, context, scope) {
		nextToken(parser, context | 262176);
		const statements = [];
		while (parser.getToken() === 0x8010003) {
			const { index, tokenValue, tokenStart, tokenIndex } = parser;
			const token = parser.getToken();
			const expr = parseLiteral(parser, context);
			if (isValidStrictMode(parser, index, tokenIndex, tokenValue)) {
				context |= 1;
				if (parser.flags & 64) throw new ParseError(parser.tokenStart, parser.currentLocation, 9);
				if (parser.flags & 4096) throw new ParseError(parser.tokenStart, parser.currentLocation, 15);
			}
			statements.push(parseDirective(parser, context, expr, token, tokenStart));
		}
		while (parser.getToken() !== 1048576) statements.push(parseStatementListItem(parser, context, scope, void 0, {}, 4));
		return statements;
	}
	function parseModuleItemList(parser, context, scope) {
		nextToken(parser, context | 32);
		const statements = [];
		while (parser.getToken() === 0x8010003) {
			const { tokenStart } = parser;
			const token = parser.getToken();
			statements.push(parseDirective(parser, context, parseLiteral(parser, context), token, tokenStart));
		}
		while (parser.getToken() !== 1048576) statements.push(parseModuleItem(parser, context, scope));
		return statements;
	}
	function parseModuleItem(parser, context, scope) {
		if (parser.getToken() === 133) Object.assign(parser.leadingDecorators, {
			start: parser.tokenStart,
			decorators: parseDecorators(parser, context, void 0)
		});
		let moduleItem;
		switch (parser.getToken()) {
			case 20564:
				moduleItem = parseExportDeclaration(parser, context, scope);
				break;
			case 86106:
				if (parser.leadingDecorators.decorators.length) parser.report(172);
				moduleItem = parseImportDeclaration(parser, context, scope);
				break;
			default: moduleItem = parseStatementListItem(parser, context, scope, void 0, {}, 4);
		}
		return moduleItem;
	}
	function parseStatementListItem(parser, context, scope, privateScope, labels, origin = 2) {
		const start = parser.tokenStart;
		if (parser.leadingDecorators.decorators.length && parser.getToken() !== 86094) parser.report(172);
		switch (parser.getToken()) {
			case 86104: return parseFunctionDeclaration(parser, context, scope, privateScope, 1, 0, 0, start, origin);
			case 133: if (!(parser.features & 1)) parser.report(30, "@");
			case 86094: return parseClassDeclaration(parser, context, scope, privateScope, 0);
			case 86090: return parseLexicalDeclaration(parser, context, scope, privateScope, 16);
			case 241737: return parseLetIdentOrVarDeclarationStatement(parser, context, scope, privateScope, origin);
			case 209013: return parseUsingDeclarationOrExpressionStatement(parser, context, scope, privateScope, labels, origin);
			case 209006:
				if ((context & 2048 || context & 2 && context & 8) && nextTokenIsUsingOnSameLine(parser)) return parseAwaitUsingDeclarationOrExpressionStatement(parser, context, scope, privateScope, labels, origin);
				return parseStatement(parser, context, scope, privateScope, labels, 1, origin);
			case 20564: parser.report(103, "export");
			case 86106:
				nextToken(parser, context);
				switch (parser.getToken()) {
					case 67174411: return parseImportCallDeclaration(parser, context, privateScope, start);
					case 67108877: return parseImportMetaDeclaration(parser, context, start);
					default: parser.report(103, "import");
				}
			case 209005: return parseAsyncArrowOrAsyncFunctionDeclaration(parser, context, scope, privateScope, labels, 1, origin);
			default: return parseStatement(parser, context, scope, privateScope, labels, 1, origin);
		}
	}
	function parseStatement(parser, context, scope, privateScope, labels, allowFuncDecl, origin = 0) {
		switch (parser.getToken()) {
			case 86088: return parseVariableStatement(parser, context, scope, privateScope);
			case 20572: return parseReturnStatement(parser, context, privateScope);
			case 20569: return parseIfStatement(parser, context, scope, privateScope, labels);
			case 20567: return parseForStatement(parser, context, scope, privateScope, labels);
			case 20562: return parseDoWhileStatement(parser, context, scope, privateScope, labels);
			case 20578: return parseWhileStatement(parser, context, scope, privateScope, labels);
			case 86110: return parseSwitchStatement(parser, context, scope, privateScope, labels);
			case 0x40100011: return parseEmptyStatement(parser, context);
			case 2162700: return parseBlock(parser, context, scope?.createChildScope(), privateScope, labels, parser.tokenStart);
			case 86112: return parseThrowStatement(parser, context, privateScope);
			case 20555: return parseBreakStatement(parser, context, labels);
			case 20559: return parseContinueStatement(parser, context, labels);
			case 20577: return parseTryStatement(parser, context, scope, privateScope, labels);
			case 20579: return parseWithStatement(parser, context, scope, privateScope, labels);
			case 20560: return parseDebuggerStatement(parser, context);
			case 209005: return parseAsyncArrowOrAsyncFunctionDeclaration(parser, context, scope, privateScope, labels, 0, origin);
			case 20557: parser.report(164);
			case 20566: parser.report(165);
			case 86104: parser.report(context & 1 ? 76 : !parser.options.webcompat ? 78 : 77);
			case 86094: parser.report(79);
			default: return parseExpressionOrLabelledStatement(parser, context, scope, privateScope, labels, allowFuncDecl, origin);
		}
	}
	function parseExpressionOrLabelledStatement(parser, context, scope, privateScope, labels, allowFuncDecl, origin) {
		const { tokenValue, tokenStart } = parser;
		const token = parser.getToken();
		let expr;
		switch (token) {
			case 241737:
				expr = parseIdentifier(parser, context);
				if (context & 1) parser.report(85);
				if (parser.getToken() === 69271571) parser.report(84);
				break;
			default: expr = parsePrimaryExpression(parser, context, privateScope, 2, 0, 1, 0, 1, parser.tokenStart, 0, 1);
		}
		return finishExpressionOrLabelledStatement(parser, context, scope, privateScope, labels, allowFuncDecl, expr, token, tokenValue, tokenStart, origin);
	}
	function finishExpressionOrLabelledStatement(parser, context, scope, privateScope, labels, allowFuncDecl, initialExpression, token, tokenValue, tokenStart, origin) {
		if (token & 143360 && parser.getToken() === 21) return parseLabelledStatement(parser, context, scope, privateScope, labels, tokenValue, initialExpression, token, allowFuncDecl, tokenStart, origin);
		let expression = parseMemberOrUpdateExpression(parser, context, privateScope, initialExpression, 0, 0, tokenStart);
		expression = parseAssignmentExpression(parser, context, privateScope, 0, 0, tokenStart, expression);
		if (parser.getToken() === 18) expression = parseSequenceExpression(parser, context, privateScope, 0, tokenStart, expression);
		return parseExpressionStatement(parser, context, expression, tokenStart);
	}
	function parseBlock(parser, context, scope, privateScope, labels, start = parser.tokenStart, type = "BlockStatement") {
		const body = [];
		consume(parser, context | 32, 2162700);
		while (parser.getToken() !== 0x4010000f) body.push(parseStatementListItem(parser, context, scope, privateScope, { parent: labels }));
		consume(parser, context | 32, 0x4010000f);
		return parser.finishNode({
			type,
			body
		}, start);
	}
	function parseReturnStatement(parser, context, privateScope) {
		if ((context & 4096) === 0) parser.report(92);
		const start = parser.tokenStart;
		nextToken(parser, context | 32);
		const argument = parser.flags & 1 || parser.getToken() & 1048576 ? null : parseExpressions(parser, context, privateScope, 0, 1, parser.tokenStart);
		matchOrInsertSemicolon(parser, context | 32);
		return parser.finishNode({
			type: "ReturnStatement",
			argument
		}, start);
	}
	function parseExpressionStatement(parser, context, expression, start) {
		matchOrInsertSemicolon(parser, context | 32);
		return parser.finishNode({
			type: "ExpressionStatement",
			expression
		}, start);
	}
	function parseLabelledStatement(parser, context, scope, privateScope, labels, value, expr, token, allowFuncDecl, start, origin) {
		validateBindingIdentifier(parser, context, 0, token, 1);
		validateAndDeclareLabel(parser, labels, value);
		nextToken(parser, context | 32);
		const body = allowFuncDecl && (context & 1) === 0 && parser.options.webcompat && parser.getToken() === 86104 ? parseFunctionDeclaration(parser, context, scope?.createChildScope(), privateScope, 0, 0, 0, parser.tokenStart, origin) : parseStatement(parser, context, scope, privateScope, labels, allowFuncDecl, origin);
		return parser.finishNode({
			type: "LabeledStatement",
			label: expr,
			body
		}, start);
	}
	function parseAsyncArrowOrAsyncFunctionDeclaration(parser, context, scope, privateScope, labels, allowFuncDecl, origin) {
		const { tokenValue, tokenStart: start } = parser;
		const token = parser.getToken();
		let expr = parseIdentifier(parser, context);
		if (parser.getToken() === 21) return parseLabelledStatement(parser, context, scope, privateScope, labels, tokenValue, expr, token, 1, start, origin);
		const asyncNewLine = parser.flags & 1;
		if (!asyncNewLine) {
			if (parser.getToken() === 86104) {
				if (!allowFuncDecl) parser.report(125);
				return parseFunctionDeclaration(parser, context, scope, privateScope, 1, 0, 1, start, origin);
			}
			if (isValidIdentifier(context, parser.getToken())) {
				expr = parseAsyncArrowAfterIdent(parser, context, privateScope, 1, start);
				if (parser.getToken() === 18) expr = parseSequenceExpression(parser, context, privateScope, 0, start, expr);
				return parseExpressionStatement(parser, context, expr, start);
			}
		}
		if (parser.getToken() === 67174411) expr = parseAsyncArrowOrCallExpression(parser, context, privateScope, expr, 1, 1, asyncNewLine, start);
		else {
			if (parser.getToken() === 10) {
				classifyIdentifier(parser, context, token);
				if ((token & 36864) === 36864) parser.flags |= 256;
				expr = parseArrowFromIdentifier(parser, context | 2048, privateScope, parser.tokenValue, expr, 0, 1, 0, start);
			}
			parser.assignable = 1;
		}
		expr = parseMemberOrUpdateExpression(parser, context, privateScope, expr, 0, 0, start);
		expr = parseAssignmentExpression(parser, context, privateScope, 0, 0, start, expr);
		parser.assignable = 1;
		if (parser.getToken() === 18) expr = parseSequenceExpression(parser, context, privateScope, 0, start, expr);
		return parseExpressionStatement(parser, context, expr, start);
	}
	function parseDirective(parser, context, expression, token, start) {
		const endIndex = parser.startIndex;
		if (token !== 0x40100011) {
			parser.assignable = 2;
			expression = parseMemberOrUpdateExpression(parser, context, void 0, expression, 0, 0, start);
			if (parser.getToken() !== 0x40100011) {
				expression = parseAssignmentExpression(parser, context, void 0, 0, 0, start, expression);
				if (parser.getToken() === 18) expression = parseSequenceExpression(parser, context, void 0, 0, start, expression);
			}
			matchOrInsertSemicolon(parser, context | 32);
		}
		const node = {
			type: "ExpressionStatement",
			expression
		};
		if (expression.type === "Literal" && typeof expression.value === "string") node.directive = parser.source.slice(start.index + 1, endIndex - 1);
		return parser.finishNode(node, start);
	}
	function parseEmptyStatement(parser, context) {
		const start = parser.tokenStart;
		nextToken(parser, context | 32);
		return parser.finishNode({ type: "EmptyStatement" }, start);
	}
	function parseThrowStatement(parser, context, privateScope) {
		const start = parser.tokenStart;
		nextToken(parser, context | 32);
		if (parser.flags & 1) parser.report(90);
		const argument = parseExpressions(parser, context, privateScope, 0, 1, parser.tokenStart);
		matchOrInsertSemicolon(parser, context | 32);
		return parser.finishNode({
			type: "ThrowStatement",
			argument
		}, start);
	}
	function parseIfStatement(parser, context, scope, privateScope, labels) {
		const start = parser.tokenStart;
		nextToken(parser, context);
		consume(parser, context | 32, 67174411);
		parser.assignable = 1;
		const test = parseExpressions(parser, context, privateScope, 0, 1, parser.tokenStart);
		consume(parser, context | 32, 16);
		const consequent = parseConsequentOrAlternative(parser, context, scope, privateScope, labels);
		let alternate = null;
		if (parser.getToken() === 20563) {
			nextToken(parser, context | 32);
			alternate = parseConsequentOrAlternative(parser, context, scope, privateScope, labels);
		}
		return parser.finishNode({
			type: "IfStatement",
			test,
			consequent,
			alternate
		}, start);
	}
	function parseConsequentOrAlternative(parser, context, scope, privateScope, labels) {
		const { tokenStart } = parser;
		return context & 1 || !parser.options.webcompat || parser.getToken() !== 86104 ? parseStatement(parser, context, scope, privateScope, { parent: labels }, 0) : parseFunctionDeclaration(parser, context, scope?.createChildScope(), privateScope, 0, 0, 0, tokenStart);
	}
	function parseSwitchStatement(parser, context, scope, privateScope, labels) {
		const start = parser.tokenStart;
		nextToken(parser, context);
		consume(parser, context | 32, 67174411);
		const discriminant = parseExpressions(parser, context, privateScope, 0, 1, parser.tokenStart);
		consume(parser, context, 16);
		consume(parser, context, 2162700);
		const cases = [];
		let seenDefault = 0;
		scope = scope?.createChildScope(8);
		while (parser.getToken() !== 0x4010000f) {
			const { tokenStart } = parser;
			let test = null;
			const consequent = [];
			if (consumeOpt(parser, context | 32, 20556)) test = parseExpressions(parser, context, privateScope, 0, 1, parser.tokenStart);
			else {
				consume(parser, context | 32, 20561);
				if (seenDefault) parser.report(89);
				seenDefault = 1;
			}
			consume(parser, context | 32, 21);
			while (parser.getToken() !== 20556 && parser.getToken() !== 0x4010000f && parser.getToken() !== 20561) {
				const statement = parseStatementListItem(parser, context | 4, scope, privateScope, { parent: labels });
				if (statement.type === "VariableDeclaration" && (statement.kind === "using" || statement.kind === "await using")) parser.report(30, statement.kind);
				consequent.push(statement);
			}
			cases.push(parser.finishNode({
				type: "SwitchCase",
				test,
				consequent
			}, tokenStart));
		}
		consume(parser, context | 32, 0x4010000f);
		return parser.finishNode({
			type: "SwitchStatement",
			discriminant,
			cases
		}, start);
	}
	function parseWhileStatement(parser, context, scope, privateScope, labels) {
		const start = parser.tokenStart;
		nextToken(parser, context);
		consume(parser, context | 32, 67174411);
		const test = parseExpressions(parser, context, privateScope, 0, 1, parser.tokenStart);
		consume(parser, context | 32, 16);
		const body = parseIterationStatementBody(parser, context, scope, privateScope, labels);
		return parser.finishNode({
			type: "WhileStatement",
			test,
			body
		}, start);
	}
	function parseIterationStatementBody(parser, context, scope, privateScope, labels) {
		return parseStatement(parser, (context | 131072) ^ 131072 | 128, scope, privateScope, {
			loop: 1,
			parent: labels
		}, 0);
	}
	function parseContinueStatement(parser, context, labels) {
		if ((context & 128) === 0) parser.report(68);
		const start = parser.tokenStart;
		nextToken(parser, context);
		let label = null;
		if ((parser.flags & 1) === 0 && parser.getToken() & 143360) {
			const { tokenValue } = parser;
			if (!isValidLabel(parser, labels, tokenValue, 1)) parser.report(140, tokenValue);
			label = parseIdentifier(parser, context | 32);
		}
		matchOrInsertSemicolon(parser, context | 32);
		return parser.finishNode({
			type: "ContinueStatement",
			label
		}, start);
	}
	function parseBreakStatement(parser, context, labels) {
		const start = parser.tokenStart;
		nextToken(parser, context | 32);
		let label = null;
		if ((parser.flags & 1) === 0 && parser.getToken() & 143360) {
			const { tokenValue } = parser;
			if (!isValidLabel(parser, labels, tokenValue, 0)) parser.report(140, tokenValue);
			label = parseIdentifier(parser, context | 32);
		} else if ((context & 132) === 0) parser.report(69);
		matchOrInsertSemicolon(parser, context | 32);
		return parser.finishNode({
			type: "BreakStatement",
			label
		}, start);
	}
	function parseWithStatement(parser, context, scope, privateScope, labels) {
		const start = parser.tokenStart;
		nextToken(parser, context);
		if (context & 1) parser.report(91);
		consume(parser, context | 32, 67174411);
		const object = parseExpressions(parser, context, privateScope, 0, 1, parser.tokenStart);
		consume(parser, context | 32, 16);
		const body = parseStatement(parser, context, scope, privateScope, labels, 0, 2);
		return parser.finishNode({
			type: "WithStatement",
			object,
			body
		}, start);
	}
	function parseDebuggerStatement(parser, context) {
		const start = parser.tokenStart;
		nextToken(parser, context | 32);
		matchOrInsertSemicolon(parser, context | 32);
		return parser.finishNode({ type: "DebuggerStatement" }, start);
	}
	function parseTryStatement(parser, context, scope, privateScope, labels) {
		const start = parser.tokenStart;
		nextToken(parser, context | 32);
		const block = parseBlock(parser, context, scope?.createChildScope(16), privateScope, { parent: labels });
		const { tokenStart } = parser;
		const handler = consumeOpt(parser, context | 32, 20557) ? parseCatchBlock(parser, context, scope, privateScope, labels, tokenStart) : null;
		let finalizer = null;
		if (parser.getToken() === 20566) {
			nextToken(parser, context | 32);
			finalizer = parseBlock(parser, context, scope?.createChildScope(4), privateScope, { parent: labels });
		}
		if (!handler && !finalizer) parser.report(88);
		return parser.finishNode({
			type: "TryStatement",
			block,
			handler,
			finalizer
		}, start);
	}
	function parseCatchBlock(parser, context, scope, privateScope, labels, start) {
		let param = null;
		if (consumeOpt(parser, context, 67174411)) {
			scope = scope?.createChildScope(4);
			param = parseBindingPattern(parser, context, scope, privateScope, (parser.getToken() & 2097152) === 2097152 ? 256 : 512);
			if (parser.getToken() === 18) parser.report(86);
			else if (parser.getToken() === 0x4040001b) parser.report(87);
			consume(parser, context | 32, 16);
		}
		const body = parseBlock(parser, context, scope?.createChildScope(32), privateScope, { parent: labels });
		return parser.finishNode({
			type: "CatchClause",
			param,
			body
		}, start);
	}
	function parseStaticBlock(parser, context, scope, privateScope, start) {
		scope = scope?.createChildScope();
		const ctorContext = 5764;
		context = (context | ctorContext) ^ ctorContext | 592128;
		return parseBlock(parser, context, scope, privateScope, {}, start, "StaticBlock");
	}
	function parseDoWhileStatement(parser, context, scope, privateScope, labels) {
		const start = parser.tokenStart;
		nextToken(parser, context | 32);
		const body = parseIterationStatementBody(parser, context, scope, privateScope, labels);
		consume(parser, context, 20578);
		consume(parser, context | 32, 67174411);
		const test = parseExpressions(parser, context, privateScope, 0, 1, parser.tokenStart);
		consume(parser, context | 32, 16);
		consumeOpt(parser, context | 32, 0x40100011);
		return parser.finishNode({
			type: "DoWhileStatement",
			body,
			test
		}, start);
	}
	function parseLetIdentOrVarDeclarationStatement(parser, context, scope, privateScope, origin) {
		const { tokenValue, tokenStart, currentLocation } = parser;
		const token = parser.getToken();
		let expr = parseIdentifier(parser, context);
		if (parser.getToken() & 2240512 && (parser.getToken() & 20480) !== 20480) {
			const declarations = parseVariableDeclarationList(parser, context, scope, privateScope, 8);
			matchOrInsertSemicolon(parser, context | 32);
			return parser.finishNode({
				type: "VariableDeclaration",
				kind: "let",
				declarations
			}, tokenStart);
		}
		parser.assignable = 1;
		if (context & 1) parser.report(85);
		if (parser.getToken() === 21) return parseLabelledStatement(parser, context, scope, privateScope, {}, tokenValue, expr, token, 0, tokenStart, origin);
		if (parser.getToken() === 10) {
			let scope = void 0;
			if (parser.options.lexical) scope = createArrowHeadParsingScope(parser, context, tokenValue, tokenStart, currentLocation);
			parser.flags = (parser.flags | 128) ^ 128;
			expr = parseArrowFunctionExpression(parser, context, scope, privateScope, [expr], 0, tokenStart);
		} else {
			expr = parseMemberOrUpdateExpression(parser, context, privateScope, expr, 0, 0, tokenStart);
			expr = parseAssignmentExpression(parser, context, privateScope, 0, 0, tokenStart, expr);
		}
		if (parser.getToken() === 18) expr = parseSequenceExpression(parser, context, privateScope, 0, tokenStart, expr);
		return parseExpressionStatement(parser, context, expr, tokenStart);
	}
	function nextTokenIsUsingOnSameLine(parser) {
		const { index: parserIndex, source } = parser;
		let index = parserIndex;
		while (index < parser.end) {
			const char = source.charCodeAt(index);
			if (char === 10 || char === 13 || char === 8232 || char === 8233) return false;
			if (/\s/u.test(source[index])) {
				index++;
				continue;
			}
			if (char === 47 && source.charCodeAt(index + 1) === 42) {
				index += 2;
				while (index < parser.end) {
					const commentChar = source.charCodeAt(index);
					if (commentChar === 10 || commentChar === 13 || commentChar === 8232 || commentChar === 8233) return false;
					if (commentChar === 42 && source.charCodeAt(index + 1) === 47) {
						index += 2;
						break;
					}
					index++;
				}
				continue;
			}
			break;
		}
		if (source.slice(index, index + 5) !== "using") return false;
		const following = source.codePointAt(index + 5);
		return following === void 0 || following !== 92 && !isIdentifierPart(following);
	}
	function isResourceBindingStart(token) {
		return (token & 143360) === 143360 && (token & 20480) !== 20480;
	}
	function parseUsingDeclarationOrExpressionStatement(parser, context, scope, privateScope, labels, origin) {
		const { tokenStart, tokenValue, currentLocation } = parser;
		const token = parser.getToken();
		const expression = parseIdentifier(parser, context);
		if ((parser.flags & 1) === 0 && isResourceBindingStart(parser.getToken())) {
			if (origin & 4 && context & 8 && (context & 2) === 0 && (context & 4096) === 0) parser.report(30, KeywordDescTable[parser.getToken() & 255]);
			return parseLexicalDeclaration(parser, context, scope, privateScope, 16, origin, "using", tokenStart, 1);
		}
		parser.assignable = 1;
		if (parser.getToken() === 10) {
			let arrowScope = void 0;
			if (parser.options.lexical) arrowScope = createArrowHeadParsingScope(parser, context, tokenValue, tokenStart, currentLocation);
			parser.flags = (parser.flags | 128) ^ 128;
			return parseExpressionStatement(parser, context, parseArrowFunctionExpression(parser, context, arrowScope, privateScope, [expression], 0, tokenStart), tokenStart);
		}
		return finishExpressionOrLabelledStatement(parser, context, scope, privateScope, labels, 1, expression, token, tokenValue, tokenStart, origin);
	}
	function parseAwaitUsingDeclarationOrExpressionStatement(parser, context, scope, privateScope, labels, origin) {
		const start = parser.tokenStart;
		if (context & 524288) parser.report(179);
		nextToken(parser, context | 32);
		let argument;
		if ((parser.flags & 1) === 0 && parser.getToken() === 209013) {
			const usingStart = parser.tokenStart;
			const usingIdentifier = parseIdentifier(parser, context);
			if ((parser.flags & 1) === 0 && isResourceBindingStart(parser.getToken())) return parseLexicalDeclaration(parser, context, scope, privateScope, 16, origin, "await using", start, 1);
			argument = parseMemberOrUpdateExpression(parser, context, privateScope, usingIdentifier, 0, 0, usingStart);
		} else argument = parseLeftHandSideExpression(parser, context, privateScope, 0, 0, 1);
		if (parser.getToken() === 8391735) parser.report(33);
		parser.assignable = 2;
		return finishExpressionOrLabelledStatement(parser, context, scope, privateScope, labels, 0, parser.finishNode({
			type: "AwaitExpression",
			argument
		}, start), 1048576, "", start, origin);
	}
	function parseLexicalDeclaration(parser, context, scope, privateScope, kind, origin = 0, declarationKind, declarationStart = parser.tokenStart, keywordConsumed = 0) {
		const start = declarationStart;
		if (!keywordConsumed) nextToken(parser, context);
		const declarations = parseVariableDeclarationList(parser, context, scope, privateScope, kind, origin, declarationKind);
		matchOrInsertSemicolon(parser, context | 32);
		return parser.finishNode({
			type: "VariableDeclaration",
			kind: declarationKind ?? (kind & 8 ? "let" : "const"),
			declarations
		}, start);
	}
	function parseVariableStatement(parser, context, scope, privateScope, origin = 0) {
		const start = parser.tokenStart;
		nextToken(parser, context);
		const declarations = parseVariableDeclarationList(parser, context, scope, privateScope, 4, origin);
		matchOrInsertSemicolon(parser, context | 32);
		return parser.finishNode({
			type: "VariableDeclaration",
			kind: "var",
			declarations
		}, start);
	}
	function parseVariableDeclarationList(parser, context, scope, privateScope, kind, origin = 0, declarationKind) {
		let bindingCount = 1;
		const firstDeclaration = parseVariableDeclaration(parser, context, scope, privateScope, kind, origin, declarationKind);
		const list = [firstDeclaration];
		const resourceNames = declarationKind && parser.options.lexical ? /* @__PURE__ */ new Set([firstDeclaration.id.name]) : void 0;
		while (consumeOpt(parser, context, 18)) {
			bindingCount++;
			const declaration = parseVariableDeclaration(parser, context, scope, privateScope, kind, origin, declarationKind);
			if (resourceNames) {
				const { name } = declaration.id;
				if (resourceNames.has(name)) parser.report(147, name);
				resourceNames.add(name);
			}
			list.push(declaration);
		}
		if (bindingCount > 1 && origin & 32 && parser.getToken() & 262144) parser.report(61, KeywordDescTable[parser.getToken() & 255]);
		return list;
	}
	function parseVariableDeclaration(parser, context, scope, privateScope, kind, origin, declarationKind) {
		const { tokenStart } = parser;
		const token = parser.getToken();
		let init = null;
		if (declarationKind && (token & 2097152) === 2097152) parser.report(50);
		const id = parseBindingPattern(parser, context, scope, privateScope, kind, origin);
		if (parser.getToken() === 0x4040001b) {
			nextToken(parser, context | 32);
			init = parseExpression(parser, context, privateScope, 1, 0, parser.tokenStart, origin);
			if (origin & 32) {
				if (parser.getToken() === 471156 || parser.getToken() === 8673330 && (token & 2097152 || (kind & 4) === 0 || context & 1 || !parser.options.webcompat)) throw new ParseError(tokenStart, parser.currentLocation, 60, parser.getToken() === 471156 ? "of" : "in");
			}
		} else if ((kind & 16 || (token & 2097152) > 0) && (parser.getToken() & 262144) !== 262144) parser.report(59, declarationKind ?? (kind & 16 ? "const" : "destructuring"));
		return parser.finishNode({
			type: "VariableDeclarator",
			id,
			init
		}, tokenStart);
	}
	function parseForStatement(parser, context, scope, privateScope, labels) {
		const start = parser.tokenStart;
		nextToken(parser, context);
		const forAwait = ((context & 2048) > 0 || (context & 2) > 0 && (context & 8) > 0) && consumeOpt(parser, context, 209006);
		consume(parser, context | 32, 67174411);
		scope = scope?.createChildScope(1);
		let test = null;
		let update = null;
		let destructible = 0;
		let init = null;
		let isVarDecl = parser.getToken() === 86088 || parser.getToken() === 241737 || parser.getToken() === 86090 || parser.getToken() === 209013;
		let resourceDeclarationKind;
		let consumedForOfDelimiter = false;
		let right;
		const { tokenStart } = parser;
		const token = parser.getToken();
		if (isVarDecl) {
			if (token === 241737) {
				init = parseIdentifier(parser, context);
				if (parser.getToken() & 2240512 && (parser.getToken() & 20480) !== 20480) {
					init = parser.finishNode({
						type: "VariableDeclaration",
						kind: "let",
						declarations: parseVariableDeclarationList(parser, context | 131072, scope, privateScope, 8, 32)
					}, tokenStart);
					parser.assignable = 1;
				} else if (context & 1) parser.report(67);
				else {
					isVarDecl = false;
					parser.assignable = 1;
					init = parseMemberOrUpdateExpression(parser, context, privateScope, init, 0, 0, tokenStart);
					if (parser.getToken() === 471156) parser.report(117);
				}
			} else if (token === 209013) {
				const usingIdentifier = parseIdentifier(parser, context);
				if ((parser.flags & 1) !== 0 || !isResourceBindingStart(parser.getToken())) {
					isVarDecl = false;
					parser.assignable = 1;
					init = parseMemberOrUpdateExpression(parser, context, privateScope, usingIdentifier, 0, 0, tokenStart);
				} else if (parser.getToken() === 471156) {
					const ofStart = parser.tokenStart;
					const ofEnd = parser.currentLocation;
					const ofToken = parser.getToken();
					const ofValue = parser.tokenValue;
					const ofIdentifier = parseIdentifier(parser, context);
					if (parser.getToken() !== 0x4040001b && parser.getToken() !== 8673330 && parser.getToken() !== 0x40100011 && parser.getToken() !== 18) {
						isVarDecl = false;
						consumedForOfDelimiter = true;
						parser.assignable = 1;
						init = usingIdentifier;
					} else {
						resourceDeclarationKind = "using";
						validateBindingIdentifier(parser, context, 16, ofToken, 0);
						scope?.addBlockName(context, ofValue, 16, ofStart, ofEnd, 32);
						let declarationInitializer = null;
						if (parser.getToken() === 0x4040001b) {
							nextToken(parser, context | 32);
							declarationInitializer = parseExpression(parser, context | 131072, privateScope, 1, 0, parser.tokenStart);
							if ((parser.getToken() & 262144) === 262144) throw new ParseError(ofStart, parser.currentLocation, 60, parser.getToken() === 471156 ? "of" : "in");
						} else if (parser.getToken() !== 8673330) parser.report(59, resourceDeclarationKind);
						const declarations = [parser.finishNode({
							type: "VariableDeclarator",
							id: ofIdentifier,
							init: declarationInitializer
						}, ofStart)];
						const resourceNames = parser.options.lexical ? /* @__PURE__ */ new Set([ofValue]) : void 0;
						while (consumeOpt(parser, context | 131072, 18)) {
							const declaration = parseVariableDeclaration(parser, context | 131072, scope, privateScope, 16, 32, resourceDeclarationKind);
							if (resourceNames) {
								const { name } = declaration.id;
								if (resourceNames.has(name)) parser.report(147, name);
								resourceNames.add(name);
							}
							declarations.push(declaration);
						}
						if (declarations.length > 1 && parser.getToken() & 262144) parser.report(61, KeywordDescTable[parser.getToken() & 255]);
						init = parser.finishNode({
							type: "VariableDeclaration",
							kind: resourceDeclarationKind,
							declarations
						}, tokenStart);
						parser.assignable = 1;
					}
				} else {
					resourceDeclarationKind = "using";
					init = parser.finishNode({
						type: "VariableDeclaration",
						kind: resourceDeclarationKind,
						declarations: parseVariableDeclarationList(parser, context | 131072, scope, privateScope, 16, 32, resourceDeclarationKind)
					}, tokenStart);
					parser.assignable = 1;
				}
			} else {
				nextToken(parser, context);
				init = parser.finishNode(token === 86088 ? {
					type: "VariableDeclaration",
					kind: "var",
					declarations: parseVariableDeclarationList(parser, context | 131072, scope, privateScope, 4, 32)
				} : {
					type: "VariableDeclaration",
					kind: "const",
					declarations: parseVariableDeclarationList(parser, context | 131072, scope, privateScope, 16, 32)
				}, tokenStart);
				parser.assignable = 1;
			}
		} else if (token === 209006 && (context & 2048 || context & 2 && context & 8)) {
			if (context & 524288) parser.report(179);
			nextToken(parser, context | 32);
			let awaitArgument;
			if ((parser.flags & 1) === 0 && parser.getToken() === 209013) {
				const usingStart = parser.tokenStart;
				const usingIdentifier = parseIdentifier(parser, context);
				if ((parser.flags & 1) === 0 && isResourceBindingStart(parser.getToken())) {
					resourceDeclarationKind = "await using";
					isVarDecl = true;
					init = parser.finishNode({
						type: "VariableDeclaration",
						kind: resourceDeclarationKind,
						declarations: parseVariableDeclarationList(parser, context | 131072, scope, privateScope, 16, 32, resourceDeclarationKind)
					}, tokenStart);
					parser.assignable = 1;
				} else awaitArgument = parseMemberOrUpdateExpression(parser, context, privateScope, usingIdentifier, 0, 0, usingStart);
			} else awaitArgument = parseLeftHandSideExpression(parser, context, privateScope, 0, 0, 1);
			if (!isVarDecl) {
				if (parser.getToken() === 8391735) parser.report(33);
				parser.assignable = 2;
				init = parser.finishNode({
					type: "AwaitExpression",
					argument: awaitArgument
				}, tokenStart);
			}
		} else if (forAwait && token === 209005) {
			const asyncIdentifier = parseIdentifier(parser, context);
			parser.assignable = 1;
			init = parseMemberOrUpdateExpression(parser, context | 131072, privateScope, asyncIdentifier, 0, 0, tokenStart);
		} else if (token === 0x40100011) {
			if (forAwait) parser.report(82);
		} else if ((token & 2097152) === 2097152) {
			const patternStart = parser.tokenStart;
			init = token === 2162700 ? parseObjectLiteralOrPattern(parser, context, void 0, privateScope, 1, 0, 0, 2, 32) : parseArrayExpressionOrPattern(parser, context, void 0, privateScope, 1, 0, 0, 2, 32);
			destructible = parser.destructible;
			if (destructible & 64) parser.report(63);
			parser.assignable = destructible & 16 ? 2 : 1;
			init = parseMemberOrUpdateExpression(parser, context | 131072, privateScope, init, 0, 0, patternStart);
		} else init = parseLeftHandSideExpression(parser, context | 131072, privateScope, 1, 0, 1);
		if (consumedForOfDelimiter || (parser.getToken() & 262144) === 262144) {
			if (consumedForOfDelimiter || parser.getToken() === 471156) {
				if (parser.assignable & 2) parser.report(80, forAwait ? "await" : "of");
				reinterpretToPattern(parser, init);
				if (!consumedForOfDelimiter) nextToken(parser, context | 32);
				right = parseExpression(parser, context, privateScope, 1, 0, parser.tokenStart);
				consume(parser, context | 32, 16);
				const body = parseIterationStatementBody(parser, context, scope, privateScope, labels);
				return parser.finishNode({
					type: "ForOfStatement",
					left: init,
					right,
					body,
					await: forAwait
				}, start);
			}
			if (resourceDeclarationKind) parser.report(30, "in");
			if (parser.assignable & 2) parser.report(80, "in");
			reinterpretToPattern(parser, init);
			nextToken(parser, context | 32);
			if (forAwait) parser.report(82);
			right = parseExpressions(parser, context, privateScope, 0, 1, parser.tokenStart);
			consume(parser, context | 32, 16);
			const body = parseIterationStatementBody(parser, context, scope, privateScope, labels);
			return parser.finishNode({
				type: "ForInStatement",
				body,
				left: init,
				right
			}, start);
		}
		if (forAwait) parser.report(82);
		if (!isVarDecl) {
			if (destructible & 8 && parser.getToken() !== 0x4040001b) parser.report(80, "loop");
			init = parseAssignmentExpression(parser, context | 131072, privateScope, 0, 0, tokenStart, init);
		}
		if (parser.getToken() === 18) init = parseSequenceExpression(parser, context, privateScope, 0, tokenStart, init);
		consume(parser, context | 32, 0x40100011);
		if (parser.getToken() !== 0x40100011) test = parseExpressions(parser, context, privateScope, 0, 1, parser.tokenStart);
		consume(parser, context | 32, 0x40100011);
		if (parser.getToken() !== 16) update = parseExpressions(parser, context, privateScope, 0, 1, parser.tokenStart);
		consume(parser, context | 32, 16);
		const body = parseIterationStatementBody(parser, context, scope, privateScope, labels);
		return parser.finishNode({
			type: "ForStatement",
			init,
			test,
			update,
			body
		}, start);
	}
	function parseRestrictedIdentifier(parser, context, scope) {
		if (!isValidIdentifier(context, parser.getToken())) parser.report(120);
		if ((parser.getToken() & 537079808) === 537079808) parser.report(121);
		scope?.addBlockName(context, parser.tokenValue, 8, parser.tokenStart, parser.currentLocation);
		return parseIdentifier(parser, context);
	}
	function parseImportDeclaration(parser, context, scope) {
		const start = parser.tokenStart;
		nextToken(parser, context);
		let source;
		let sourceParsed = false;
		let phase = null;
		const { tokenStart } = parser;
		let specifiers = [];
		if (parser.getToken() === 0x8010003) source = parseLiteral(parser, context);
		else {
			if (parser.getToken() & 143360) {
				const token = parser.getToken();
				const { tokenValue, tokenStart: start, currentLocation } = parser;
				const isPhaseDefer = parser.features & 2 && (token & -0x80000000) === 0 && tokenValue == "defer";
				const isPhaseSource = parser.features & 4 && (token & -0x80000000) === 0 && tokenValue == "source";
				if (isPhaseDefer || isPhaseSource) {
					const phaseOrLocal = parseIdentifier(parser, context);
					if (tokenValue === "defer") {
						if (parser.getToken() === 8391476) {
							phase = "defer";
							specifiers = [parseImportNamespaceSpecifier(parser, context, scope)];
						} else if (parser.getToken() === 209011 || parser.getToken() === 18) {
							scope?.addBlockName(context, tokenValue, 8, start, currentLocation);
							specifiers = [parser.finishNode({
								type: "ImportDefaultSpecifier",
								local: phaseOrLocal
							}, tokenStart)];
						} else parser.report(108);
					} else if (parser.getToken() === 209011) {
						const fromToken = parser.getToken();
						const fromStart = parser.tokenStart;
						const fromEnd = parser.currentLocation;
						const fromLocal = parseIdentifier(parser, context);
						if (parser.getToken() === 209011) {
							validateBindingIdentifier(parser, context, 16, fromToken, 0);
							scope?.addBlockName(context, fromLocal.name, 8, fromStart, fromEnd);
							phase = "source";
							specifiers = [parser.finishNode({
								type: "ImportDefaultSpecifier",
								local: fromLocal
							}, fromStart)];
						} else {
							scope?.addBlockName(context, tokenValue, 8, start, currentLocation);
							specifiers = [parser.finishNode({
								type: "ImportDefaultSpecifier",
								local: phaseOrLocal
							}, tokenStart)];
							if (parser.getToken() !== 0x8010003) parser.report(105, "Import");
							source = parseLiteral(parser, context);
							sourceParsed = true;
						}
					} else if (parser.getToken() & 143360) {
						phase = "source";
						const localStart = parser.tokenStart;
						const local = parseRestrictedIdentifier(parser, context, scope);
						specifiers = [parser.finishNode({
							type: "ImportDefaultSpecifier",
							local
						}, localStart)];
					} else if (parser.getToken() === 18) {
						scope?.addBlockName(context, tokenValue, 8, start, currentLocation);
						specifiers = [parser.finishNode({
							type: "ImportDefaultSpecifier",
							local: phaseOrLocal
						}, tokenStart)];
					} else parser.report(109);
				} else {
					const local = parseRestrictedIdentifier(parser, context, scope);
					specifiers = [parser.finishNode({
						type: "ImportDefaultSpecifier",
						local
					}, tokenStart)];
				}
				if (phase === null && !sourceParsed && consumeOpt(parser, context, 18)) switch (parser.getToken()) {
					case 8391476:
						specifiers.push(parseImportNamespaceSpecifier(parser, context, scope));
						break;
					case 2162700:
						parseImportSpecifierOrNamedImports(parser, context, scope, specifiers);
						break;
					default: parser.report(107);
				}
			} else switch (parser.getToken()) {
				case 8391476:
					specifiers = [parseImportNamespaceSpecifier(parser, context, scope)];
					break;
				case 2162700:
					parseImportSpecifierOrNamedImports(parser, context, scope, specifiers);
					break;
				case 67174411: return parseImportCallDeclaration(parser, context, void 0, start);
				case 67108877: return parseImportMetaDeclaration(parser, context, start);
				default: parser.report(30, KeywordDescTable[parser.getToken() & 255]);
			}
			if (!sourceParsed) source = parseModuleSpecifier(parser, context);
		}
		const attributes = parseImportAttributes(parser, context);
		const node = {
			type: "ImportDeclaration",
			specifiers,
			source,
			attributes,
			...parser.features & 2 || parser.features & 4 ? { phase } : null
		};
		matchOrInsertSemicolon(parser, context | 32);
		return parser.finishNode(node, start);
	}
	function parseImportNamespaceSpecifier(parser, context, scope) {
		const { tokenStart } = parser;
		nextToken(parser, context);
		consume(parser, context, 77932);
		if ((parser.getToken() & 0x8000000) === 0x8000000) throw new ParseError(tokenStart, parser.currentLocation, 30, KeywordDescTable[parser.getToken() & 255]);
		return parser.finishNode({
			type: "ImportNamespaceSpecifier",
			local: parseRestrictedIdentifier(parser, context, scope)
		}, tokenStart);
	}
	function parseModuleSpecifier(parser, context) {
		consume(parser, context, 209011);
		if (parser.getToken() !== 0x8010003) parser.report(105, "Import");
		return parseLiteral(parser, context);
	}
	function parseImportSpecifierOrNamedImports(parser, context, scope, specifiers) {
		nextToken(parser, context);
		while (parser.getToken() & 143360 || parser.getToken() === 0x8010003) {
			let { tokenValue, tokenStart, currentLocation } = parser;
			const start = tokenStart;
			const token = parser.getToken();
			const imported = parseModuleExportName(parser, context);
			let local;
			if (consumeOpt(parser, context, 77932)) {
				if ((parser.getToken() & 0x8000000) === 0x8000000 || parser.getToken() === 18) parser.report(106);
				else validateBindingIdentifier(parser, context, 16, parser.getToken(), 0);
				tokenValue = parser.tokenValue;
				tokenStart = parser.tokenStart;
				currentLocation = parser.currentLocation;
				local = parseIdentifier(parser, context);
			} else if (imported.type === "Identifier") {
				validateBindingIdentifier(parser, context, 16, token, 0);
				local = parser.cloneIdentifier(imported);
			} else parser.report(25, KeywordDescTable[108]);
			scope?.addBlockName(context, tokenValue, 8, tokenStart, currentLocation);
			specifiers.push(parser.finishNode({
				type: "ImportSpecifier",
				local,
				imported
			}, start));
			if (parser.getToken() !== 0x4010000f) consume(parser, context, 18);
		}
		consume(parser, context, 0x4010000f);
		return specifiers;
	}
	function parseImportMetaDeclaration(parser, context, start) {
		let expr = parseImportMetaExpression(parser, context, parser.finishNode({
			type: "Identifier",
			name: "import"
		}, start), start);
		expr = parseMemberOrUpdateExpression(parser, context, void 0, expr, 0, 0, start);
		expr = parseAssignmentExpression(parser, context, void 0, 0, 0, start, expr);
		if (parser.getToken() === 18) expr = parseSequenceExpression(parser, context, void 0, 0, start, expr);
		return parseExpressionStatement(parser, context, expr, start);
	}
	function parseImportCallDeclaration(parser, context, privateScope, start) {
		let expr = parseImportExpression(parser, context, privateScope, 0, start);
		expr = parseMemberOrUpdateExpression(parser, context, privateScope, expr, 0, 0, start);
		if (parser.getToken() === 18) expr = parseSequenceExpression(parser, context, privateScope, 0, start, expr);
		return parseExpressionStatement(parser, context, expr, start);
	}
	function parseExportDeclaration(parser, context, scope) {
		const start = parser.leadingDecorators.decorators.length ? parser.leadingDecorators.start : parser.tokenStart;
		nextToken(parser, context | 32);
		const isDefaultExport = consumeOpt(parser, context | 32, 20561);
		if (parser.leadingDecorators.decorators.length && parser.getToken() !== 86094) parser.report(172);
		const specifiers = [];
		let declaration = null;
		let source = null;
		let attributes = [];
		if (isDefaultExport) {
			switch (parser.getToken()) {
				case 86104:
					declaration = parseFunctionDeclaration(parser, context, scope, void 0, 1, 1, 0, parser.tokenStart, 4);
					break;
				case 133: if (!(parser.features & 1)) parser.report(30, "@");
				case 86094:
					declaration = parseClassDeclaration(parser, context, scope, void 0, 1);
					break;
				case 209005: {
					const { tokenStart } = parser;
					declaration = parseIdentifier(parser, context);
					const { flags } = parser;
					if ((flags & 1) === 0) {
						if (parser.getToken() === 86104) declaration = parseFunctionDeclaration(parser, context, scope, void 0, 1, 1, 1, tokenStart, 4);
						else if (parser.getToken() === 67174411) {
							declaration = parseAsyncArrowOrCallExpression(parser, context, void 0, declaration, 1, 1, flags, tokenStart);
							declaration = parseMemberOrUpdateExpression(parser, context, void 0, declaration, 0, 0, tokenStart);
							declaration = parseAssignmentExpression(parser, context, void 0, 0, 0, tokenStart, declaration);
						} else if (parser.getToken() & 143360) {
							if (scope) scope = createArrowHeadParsingScope(parser, context, parser.tokenValue, parser.tokenStart, parser.currentLocation);
							declaration = parseIdentifier(parser, context);
							declaration = parseArrowFunctionExpression(parser, context, scope, void 0, [declaration], 1, tokenStart);
						}
					}
					break;
				}
				default:
					declaration = parseExpression(parser, context, void 0, 1, 0, parser.tokenStart);
					matchOrInsertSemicolon(parser, context | 32);
			}
			if (scope) parser.declareUnboundVariable("default");
			return parser.finishNode({
				type: "ExportDefaultDeclaration",
				declaration
			}, start);
		}
		switch (parser.getToken()) {
			case 8391476: {
				nextToken(parser, context);
				let exported = null;
				if (consumeOpt(parser, context, 77932)) {
					if (scope) parser.declareUnboundVariable(parser.tokenValue);
					exported = parseModuleExportName(parser, context);
				}
				consume(parser, context, 209011);
				if (parser.getToken() !== 0x8010003) parser.report(105, "Export");
				source = parseLiteral(parser, context);
				const attributes = parseImportAttributes(parser, context);
				const node = {
					type: "ExportAllDeclaration",
					source,
					exported,
					attributes
				};
				matchOrInsertSemicolon(parser, context | 32);
				return parser.finishNode(node, start);
			}
			case 2162700: {
				nextToken(parser, context);
				const tmpExportedNames = [];
				const tmpExportedBindings = [];
				let hasLiteralLocal = 0;
				while (parser.getToken() & 143360 || parser.getToken() === 0x8010003) {
					const { tokenStart, tokenValue } = parser;
					const local = parseModuleExportName(parser, context);
					if (local.type === "Literal") hasLiteralLocal = 1;
					let exported;
					if (parser.getToken() === 77932) {
						nextToken(parser, context);
						if ((parser.getToken() & 143360) === 0 && parser.getToken() !== 0x8010003) parser.report(106);
						if (scope) {
							tmpExportedNames.push(parser.tokenValue);
							tmpExportedBindings.push(tokenValue);
						}
						exported = parseModuleExportName(parser, context);
					} else {
						if (scope) {
							tmpExportedNames.push(parser.tokenValue);
							tmpExportedBindings.push(parser.tokenValue);
						}
						exported = local.type === "Literal" ? parser.cloneStringLiteral(local) : parser.cloneIdentifier(local);
					}
					specifiers.push(parser.finishNode({
						type: "ExportSpecifier",
						local,
						exported
					}, tokenStart));
					if (parser.getToken() !== 0x4010000f) consume(parser, context, 18);
				}
				consume(parser, context, 0x4010000f);
				if (consumeOpt(parser, context, 209011)) {
					if (parser.getToken() !== 0x8010003) parser.report(105, "Export");
					source = parseLiteral(parser, context);
					attributes = parseImportAttributes(parser, context);
					if (scope) tmpExportedNames.forEach((n) => parser.declareUnboundVariable(n));
				} else {
					if (hasLiteralLocal) parser.report(174);
					if (scope) {
						tmpExportedNames.forEach((n) => parser.declareUnboundVariable(n));
						tmpExportedBindings.forEach((b) => parser.addBindingToExports(b));
					}
				}
				matchOrInsertSemicolon(parser, context | 32);
				break;
			}
			case 133: if (!(parser.features & 1)) parser.report(30, "@");
			case 86094:
				declaration = parseClassDeclaration(parser, context, scope, void 0, 2);
				break;
			case 86104:
				declaration = parseFunctionDeclaration(parser, context, scope, void 0, 1, 2, 0, parser.tokenStart, 4);
				break;
			case 241737:
				declaration = parseLexicalDeclaration(parser, context, scope, void 0, 8, 64);
				break;
			case 86090:
				declaration = parseLexicalDeclaration(parser, context, scope, void 0, 16, 64);
				break;
			case 86088:
				declaration = parseVariableStatement(parser, context, scope, void 0, 64);
				break;
			case 209005: {
				const { tokenStart } = parser;
				nextToken(parser, context);
				if ((parser.flags & 1) === 0 && parser.getToken() === 86104) {
					declaration = parseFunctionDeclaration(parser, context, scope, void 0, 1, 2, 1, tokenStart, 4);
					break;
				}
			}
			default: parser.report(30, KeywordDescTable[parser.getToken() & 255]);
		}
		const node = {
			type: "ExportNamedDeclaration",
			declaration,
			specifiers,
			source,
			attributes
		};
		return parser.finishNode(node, start);
	}
	function parseExpression(parser, context, privateScope, canAssign, inGroup, start, origin = 0) {
		let expr = parsePrimaryExpression(parser, context, privateScope, 2, 0, canAssign, inGroup, 1, start, origin, context & 131072 ? 0 : 1);
		expr = parseMemberOrUpdateExpression(parser, context, privateScope, expr, inGroup, 0, start);
		return parseAssignmentExpression(parser, context, privateScope, inGroup, 0, start, expr);
	}
	function parseSequenceExpression(parser, context, privateScope, inGroup, start, expr) {
		const expressions = [expr];
		while (consumeOpt(parser, context | 32, 18)) expressions.push(parseExpression(parser, context, privateScope, 1, inGroup, parser.tokenStart));
		return parser.finishNode({
			type: "SequenceExpression",
			expressions
		}, start);
	}
	function parseExpressions(parser, context, privateScope, inGroup, canAssign, start) {
		const expr = parseExpression(parser, context, privateScope, canAssign, inGroup, start);
		return parser.getToken() === 18 ? parseSequenceExpression(parser, context, privateScope, inGroup, start, expr) : expr;
	}
	function parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, start, left) {
		const token = parser.getToken();
		if ((token & 4194304) === 4194304) {
			if (parser.assignable & 2) parser.report(26);
			if ((token & 524288) === 524288 && parser.assignable & 4) parser.report(26);
			if (!isPattern && token === 0x4040001b && left.type === "ArrayExpression" || left.type === "ObjectExpression") reinterpretToPattern(parser, left);
			nextToken(parser, context | 32);
			const right = parseExpression(parser, context, privateScope, 1, inGroup, parser.tokenStart);
			parser.assignable = 2;
			return parser.finishNode(isPattern ? {
				type: "AssignmentPattern",
				left,
				right
			} : {
				type: "AssignmentExpression",
				left,
				operator: KeywordDescTable[token & 255],
				right
			}, start);
		}
		if ((token & 8388608) === 8388608) left = parseBinaryExpression(parser, context, privateScope, inGroup, start, 4, token, left);
		if (consumeOpt(parser, context | 32, 22)) left = parseConditionalExpression(parser, context, privateScope, left, start);
		return left;
	}
	function parseAssignmentExpressionOrPattern(parser, context, privateScope, inGroup, isPattern, start, left) {
		const token = parser.getToken();
		nextToken(parser, context | 32);
		const right = parseExpression(parser, context, privateScope, 1, inGroup, parser.tokenStart);
		left = parser.finishNode(isPattern ? {
			type: "AssignmentPattern",
			left,
			right
		} : {
			type: "AssignmentExpression",
			left,
			operator: KeywordDescTable[token & 255],
			right
		}, start);
		parser.assignable = 2;
		return left;
	}
	function parseConditionalExpression(parser, context, privateScope, test, start) {
		const consequent = parseExpression(parser, (context | 131072) ^ 131072, privateScope, 1, 0, parser.tokenStart);
		consume(parser, context | 32, 21);
		parser.assignable = 1;
		const alternate = parseExpression(parser, context, privateScope, 1, 0, parser.tokenStart);
		parser.assignable = 2;
		return parser.finishNode({
			type: "ConditionalExpression",
			test,
			consequent,
			alternate
		}, start);
	}
	function parseBinaryExpression(parser, context, privateScope, inGroup, start, minPrecedence, operator, left) {
		const bit = -((context & 131072) > 0) & 8673330;
		let t;
		let precedence;
		parser.assignable = 2;
		while (parser.getToken() & 8388608) {
			t = parser.getToken();
			precedence = t & 3840;
			if (t & 524288 && operator & 268435456 || operator & 524288 && t & 268435456) parser.report(167);
			if (precedence + ((t === 8391735) << 8) - ((bit === t) << 12) <= minPrecedence) break;
			nextToken(parser, context | 32);
			left = parser.finishNode({
				type: t & 524288 || t & 268435456 ? "LogicalExpression" : "BinaryExpression",
				left,
				right: parseBinaryExpression(parser, context, privateScope, inGroup, parser.tokenStart, precedence, t, parseLeftHandSideExpression(parser, context, privateScope, 0, inGroup, 1, (context & 131072) === 0 && 2048 > precedence ? 1 : 0)),
				operator: KeywordDescTable[t & 255]
			}, start);
		}
		if (parser.getToken() === 0x4040001b) parser.report(26);
		return left;
	}
	function parseUnaryExpression(parser, context, privateScope, isLHS, inGroup) {
		if (!isLHS) parser.report(0);
		const { tokenStart } = parser;
		const unaryOperator = parser.getToken();
		nextToken(parser, context | 32);
		const arg = parseLeftHandSideExpression(parser, context, privateScope, 0, inGroup, 1);
		if (parser.getToken() === 8391735) parser.report(33);
		if (context & 1 && unaryOperator === 16863276) {
			if (arg.type === "Identifier") parser.report(123);
			else if (isPropertyWithPrivateFieldKey(arg)) parser.report(129);
		}
		parser.assignable = 2;
		return parser.finishNode({
			type: "UnaryExpression",
			operator: KeywordDescTable[unaryOperator & 255],
			argument: arg,
			prefix: true
		}, tokenStart);
	}
	function parseAsyncExpression(parser, context, privateScope, inGroup, isLHS, canAssign, inNew, start) {
		const token = parser.getToken();
		const expr = parseIdentifier(parser, context);
		const { flags } = parser;
		if ((flags & 1) === 0) {
			if (parser.getToken() === 86104) return parseFunctionExpression(parser, context, privateScope, 1, inGroup, start);
			if (isValidIdentifier(context, parser.getToken())) {
				if (!isLHS) parser.report(0);
				if ((parser.getToken() & 36864) === 36864) parser.flags |= 256;
				return parseAsyncArrowAfterIdent(parser, context, privateScope, canAssign, start);
			}
		}
		if (!inNew && parser.getToken() === 67174411) return parseAsyncArrowOrCallExpression(parser, context, privateScope, expr, canAssign, 1, flags, start);
		if (parser.getToken() === 10) {
			classifyIdentifier(parser, context, token);
			if (inNew) parser.report(51);
			if ((token & 36864) === 36864) parser.flags |= 256;
			return parseArrowFromIdentifier(parser, context, privateScope, parser.tokenValue, expr, inNew, canAssign, 0, start);
		}
		parser.assignable = 1;
		return expr;
	}
	function parseYieldExpressionOrIdentifier(parser, context, privateScope, inGroup, canAssign, start) {
		if (inGroup) {
			if ((parser.destructible & 256) === 0) parser.firstYieldLocation ??= {
				start,
				end: parser.currentLocation
			};
			parser.destructible |= 256;
		}
		if (context & 1024) {
			nextToken(parser, context | 32);
			if (context & 8192) throw new ParseError(start, parser.startPosition, 32);
			if (!canAssign) parser.report(26);
			if (parser.getToken() === 22) parser.report(126);
			let argument = null;
			let delegate = false;
			if ((parser.flags & 1) === 0) {
				delegate = consumeOpt(parser, context | 32, 8391476);
				if (parser.getToken() & 77824 || delegate) argument = parseExpression(parser, context, privateScope, 1, 0, parser.tokenStart);
			} else if (parser.getToken() === 8391476) parser.report(30, KeywordDescTable[parser.getToken() & 255]);
			parser.assignable = 2;
			return parser.finishNode({
				type: "YieldExpression",
				argument,
				delegate
			}, start);
		}
		if (context & 1) parser.report(97, "yield");
		return parseIdentifierOrArrow(parser, context, privateScope);
	}
	function parseAwaitExpressionOrIdentifier(parser, context, privateScope, inNew, inGroup, start) {
		if (inGroup) {
			if ((parser.destructible & 128) === 0) parser.firstAwaitLocation ??= {
				start,
				end: parser.currentLocation
			};
			parser.destructible |= 128;
		}
		if (context & 524288) parser.report(179);
		const isEscaped = (parser.getToken() & -0x80000000) !== 0;
		const possibleIdentifierOrArrowFunc = parseIdentifierOrArrow(parser, context, privateScope, !isEscaped && context & 2050 ? 1 : 0);
		if (isEscaped || possibleIdentifierOrArrowFunc.type === "ArrowFunctionExpression" || (parser.getToken() & 65536) === 0) {
			if (context & 2048) throw new ParseError(start, parser.startPosition, 178);
			if (context & 2) throw new ParseError(start, parser.startPosition, 112);
			if (context & 8192 && context & 2048) throw new ParseError(start, parser.startPosition, 112);
			return possibleIdentifierOrArrowFunc;
		}
		if (context & 8192 && (context & 2050 || parser.getToken() & 143360)) throw new ParseError(start, parser.startPosition, 31);
		if (context & 2048 || context & 2 && context & 8) {
			if (inNew) throw new ParseError(start, parser.startPosition, 0);
			const argument = parseLeftHandSideExpression(parser, context, privateScope, 0, 0, 1);
			if (parser.getToken() === 8391735) parser.report(33);
			parser.assignable = 2;
			return parser.finishNode({
				type: "AwaitExpression",
				argument
			}, start);
		}
		if (context & 2) throw new ParseError(start, parser.startPosition, 98);
		return possibleIdentifierOrArrowFunc;
	}
	function parseFunctionBody(parser, context, scope, privateScope, funcNameToken, functionScope, origin = 0) {
		const { tokenStart } = parser;
		parser.flags &= -4161;
		consume(parser, context | 32, 2162700);
		const body = [];
		if (parser.getToken() !== 0x4010000f) {
			while (parser.getToken() === 0x8010003) {
				const { index, tokenStart, tokenIndex, tokenValue } = parser;
				const token = parser.getToken();
				const expr = parseLiteral(parser, context);
				if (isValidStrictMode(parser, index, tokenIndex, tokenValue)) {
					context |= 1;
					if (parser.flags & 128) throw new ParseError(tokenStart, parser.currentLocation, 66);
					if (parser.flags & 64) throw new ParseError(tokenStart, parser.currentLocation, 9);
					if (parser.flags & 4096) throw new ParseError(tokenStart, parser.currentLocation, 15);
					functionScope?.reportScopeError();
				}
				body.push(parseDirective(parser, context, expr, token, tokenStart));
			}
			if (context & 1) {
				if (funcNameToken) {
					if ((funcNameToken & 537079808) === 537079808) parser.report(121);
					if ((funcNameToken & 36864) === 36864) parser.report(40);
				}
				if (parser.flags & 512) parser.report(121);
				if (parser.flags & 256) {
					if (parser.strictReservedRange) throw new ParseError(parser.strictReservedRange[0], parser.strictReservedRange[1], 120);
					parser.report(120);
				}
			}
		}
		parser.flags = (parser.flags | 4928) ^ 4928;
		parser.destructible = (parser.destructible | 256) ^ 256;
		while (parser.getToken() !== 0x4010000f) body.push(parseStatementListItem(parser, context, scope, privateScope, {}, 4));
		consume(parser, origin & 24 ? context | 32 : context, 0x4010000f);
		parser.flags &= -4289;
		if (parser.getToken() === 0x4040001b) parser.report(26);
		return parser.finishNode({
			type: "BlockStatement",
			body
		}, tokenStart);
	}
	function parseSuperExpression(parser, context) {
		const { tokenStart } = parser;
		nextToken(parser, context);
		switch (parser.getToken()) {
			case 67108991: parser.report(169);
			case 67174411:
				if ((context & 512) === 0) parser.report(28);
				parser.assignable = 2;
				break;
			case 69271571:
			case 67108877:
				if ((context & 256) === 0) parser.report(29);
				parser.assignable = 1;
				break;
			default: parser.report(30, "super");
		}
		return parser.finishNode({ type: "Super" }, tokenStart);
	}
	function parseLeftHandSideExpression(parser, context, privateScope, canAssign, inGroup, isLHS, allowPrivateId = 0) {
		const start = parser.tokenStart;
		return parseMemberOrUpdateExpression(parser, context, privateScope, parsePrimaryExpression(parser, context, privateScope, 2, 0, canAssign, inGroup, isLHS, start, 0, allowPrivateId), inGroup, 0, start);
	}
	function parseUpdateExpression(parser, context, expr, start) {
		if (parser.assignable & 2) parser.report(55);
		const token = parser.getToken();
		nextToken(parser, context);
		parser.assignable = 2;
		return parser.finishNode({
			type: "UpdateExpression",
			argument: expr,
			operator: KeywordDescTable[token & 255],
			prefix: false
		}, start);
	}
	function parseMemberOrUpdateExpression(parser, context, privateScope, expr, inGroup, inChain, start) {
		if ((parser.getToken() & 33619968) === 33619968 && (parser.flags & 1) === 0) expr = parseUpdateExpression(parser, context, expr, start);
		else if ((parser.getToken() & 67108864) === 67108864) {
			context = (context | 131072) ^ 131072;
			switch (parser.getToken()) {
				case 67108877: {
					nextToken(parser, (context | 262152) ^ 8);
					if (context & 16 && parser.getToken() === 131 && parser.tokenValue === "super") parser.report(175);
					parser.assignable = (parser.flags & 2048) === 2048 ? 2 : 1;
					const property = parsePropertyOrPrivatePropertyName(parser, context | 64, privateScope, 1);
					expr = parser.finishNode({
						type: "MemberExpression",
						object: expr,
						computed: false,
						property,
						optional: false
					}, start);
					break;
				}
				case 69271571: {
					if ((parser.flags & 8192) === 8192) {
						parser.flags = (parser.flags | 8192) ^ 8192;
						return expr;
					}
					let restoreHasOptionalChaining = false;
					if ((parser.flags & 2048) === 2048) {
						restoreHasOptionalChaining = true;
						parser.flags = (parser.flags | 2048) ^ 2048;
					}
					nextToken(parser, context | 32);
					const { tokenStart } = parser;
					const property = parseExpressions(parser, context, privateScope, inGroup, 1, tokenStart);
					consume(parser, context, 20);
					parser.assignable = restoreHasOptionalChaining ? 2 : 1;
					expr = parser.finishNode({
						type: "MemberExpression",
						object: expr,
						computed: true,
						property,
						optional: false
					}, start);
					if (restoreHasOptionalChaining) parser.flags |= 2048;
					break;
				}
				case 67174411: {
					if ((parser.flags & 1024) === 1024) {
						parser.flags = (parser.flags | 1024) ^ 1024;
						return expr;
					}
					let restoreHasOptionalChaining = false;
					if ((parser.flags & 2048) === 2048) {
						restoreHasOptionalChaining = true;
						parser.flags = (parser.flags | 2048) ^ 2048;
					}
					const args = parseArguments(parser, context, privateScope, inGroup);
					if (!(context & 1) && parser.options.webcompat) parser.assignable = 4;
					else parser.assignable = 2;
					expr = parser.finishNode({
						type: "CallExpression",
						callee: expr,
						arguments: args,
						optional: false
					}, start);
					if (restoreHasOptionalChaining) parser.flags |= 2048;
					break;
				}
				case 67108991:
					nextToken(parser, (context | 262152) ^ 8);
					parser.flags |= 2048;
					parser.assignable = 2;
					expr = parseOptionalChain(parser, context, privateScope, expr, start);
					break;
				default:
					if ((parser.flags & 2048) === 2048) parser.report(168);
					parser.assignable = 2;
					expr = parser.finishNode({
						type: "TaggedTemplateExpression",
						tag: expr,
						quasi: parser.getToken() === 67174408 ? parseTemplate(parser, context | 64, privateScope) : parseTemplateLiteral(parser, context)
					}, start);
			}
			expr = parseMemberOrUpdateExpression(parser, context, privateScope, expr, 0, 1, start);
		}
		if (inChain === 0 && (parser.flags & 2048) === 2048) {
			parser.flags = (parser.flags | 2048) ^ 2048;
			expr = parser.finishNode({
				type: "ChainExpression",
				expression: expr
			}, start);
		}
		return expr;
	}
	function parseOptionalChain(parser, context, privateScope, expr, start) {
		let restoreHasOptionalChaining = false;
		let node;
		if (parser.getToken() === 69271571 || parser.getToken() === 67174411) {
			if ((parser.flags & 2048) === 2048) {
				restoreHasOptionalChaining = true;
				parser.flags = (parser.flags | 2048) ^ 2048;
			}
		}
		if (parser.getToken() === 69271571) {
			nextToken(parser, context | 32);
			const { tokenStart } = parser;
			const property = parseExpressions(parser, context, privateScope, 0, 1, tokenStart);
			consume(parser, context, 20);
			parser.assignable = 2;
			node = parser.finishNode({
				type: "MemberExpression",
				object: expr,
				computed: true,
				optional: true,
				property
			}, start);
		} else if (parser.getToken() === 67174411) {
			const args = parseArguments(parser, context, privateScope, 0);
			if (!(context & 1) && parser.options.webcompat) parser.assignable = 4;
			else parser.assignable = 2;
			node = parser.finishNode({
				type: "CallExpression",
				callee: expr,
				arguments: args,
				optional: true
			}, start);
		} else {
			const property = parsePropertyOrPrivatePropertyName(parser, context, privateScope, 1);
			parser.assignable = 2;
			node = parser.finishNode({
				type: "MemberExpression",
				object: expr,
				computed: false,
				optional: true,
				property
			}, start);
		}
		if (restoreHasOptionalChaining) parser.flags |= 2048;
		return node;
	}
	function parsePropertyOrPrivatePropertyName(parser, context, privateScope, allowPrivateId = 0) {
		if ((parser.getToken() & 143360) === 0 && parser.getToken() !== -0x7fffff87 && parser.getToken() !== -0x7fffff86 && (parser.getToken() !== 131 || !allowPrivateId)) parser.report(162);
		return parser.getToken() === 131 ? parsePrivateIdentifier(parser, context, privateScope, 0) : parseIdentifier(parser, context);
	}
	function parseUpdateExpressionPrefixed(parser, context, privateScope, inNew, isLHS, start) {
		if (inNew) parser.report(56);
		if (!isLHS) parser.report(0);
		const token = parser.getToken();
		nextToken(parser, context | 32);
		const arg = parseLeftHandSideExpression(parser, context, privateScope, 0, 0, 1);
		if (parser.assignable & 2) parser.report(55);
		parser.assignable = 2;
		return parser.finishNode({
			type: "UpdateExpression",
			argument: arg,
			operator: KeywordDescTable[token & 255],
			prefix: true
		}, start);
	}
	function parsePrimaryExpression(parser, context, privateScope, kind, inNew, canAssign, inGroup, isLHS, start, origin = 0, allowPrivateId = 0) {
		if ((parser.getToken() & 143360) === 143360) {
			switch (parser.getToken()) {
				case 209006:
				case -0x7ffccf92: return parseAwaitExpressionOrIdentifier(parser, context, privateScope, inNew, inGroup, start);
				case 241771: return parseYieldExpressionOrIdentifier(parser, context, privateScope, inGroup, canAssign, start);
				case 209005: return parseAsyncExpression(parser, context, privateScope, inGroup, isLHS, canAssign, inNew, start);
			}
			const { tokenValue } = parser;
			const token = parser.getToken();
			const expr = parseIdentifier(parser, context | 64);
			if (parser.getToken() === 10) {
				if (!isLHS) parser.report(0);
				classifyIdentifier(parser, context, token);
				if ((token & 36864) === 36864) parser.flags |= 256;
				return parseArrowFromIdentifier(parser, context, privateScope, tokenValue, expr, inNew, canAssign, 0, start, origin);
			}
			if (context & 16 && !(context & 32768) && !(context & 8192) && parser.tokenValue === "arguments") parser.report(132);
			if ((token & 255) === 73) {
				if (context & 1) parser.report(115);
				if (kind & 24) parser.report(100);
			}
			parser.assignable = context & 1 && (token & 537079808) === 537079808 ? 2 : 1;
			return expr;
		}
		if ((parser.getToken() & 0x8000000) === 0x8000000) return parseLiteral(parser, context);
		switch (parser.getToken()) {
			case 33619993:
			case 33619994: return parseUpdateExpressionPrefixed(parser, context, privateScope, inNew, isLHS, start);
			case 16863276:
			case 16842798:
			case 16842799:
			case 25233968:
			case 25233969:
			case 16863275:
			case 16863277: return parseUnaryExpression(parser, context, privateScope, isLHS, inGroup);
			case 86104: return parseFunctionExpression(parser, context, privateScope, 0, inGroup, start);
			case 2162700: return parseObjectLiteral(parser, context, privateScope, canAssign ? 0 : 1, inGroup);
			case 69271571: return parseArrayLiteral(parser, context, privateScope, canAssign ? 0 : 1, inGroup);
			case 67174411: return parseParenthesizedExpression(parser, context | 64, privateScope, canAssign, 1, start, origin);
			case 86021:
			case 86022:
			case 86023: return parseNullOrTrueOrFalseLiteral(parser, context);
			case 86111: return parseThisExpression(parser, context);
			case 65540: return parseRegExpLiteral(parser, context);
			case 133: if (!(parser.features & 1)) parser.report(30, "@");
			case 86094: return parseClassExpression(parser, context, privateScope, inGroup, start);
			case 86109: return parseSuperExpression(parser, context);
			case 67174409: return parseTemplateLiteral(parser, context);
			case 67174408: return parseTemplate(parser, context, privateScope);
			case 86107: return parseNewExpression(parser, context, privateScope, inGroup);
			case 0x801007d: return parseBigIntLiteral(parser, context);
			case 131: {
				if (!allowPrivateId) parser.report(30, "PrivateField");
				const { tokenStart } = parser;
				const expression = parsePrivateIdentifier(parser, context, privateScope, 0);
				if (parser.getToken() !== 8673330) throw new ParseError(tokenStart, parser.startPosition, 151);
				return expression;
			}
			case 86106: return parseImportCallOrMetaExpression(parser, context, privateScope, inNew, inGroup, start);
			case 8456256: if (parser.options.jsx) return parseJSXRootElementOrFragment(parser, context, privateScope, 0, parser.tokenStart);
			default:
				if (isValidIdentifier(context, parser.getToken())) return parseIdentifierOrArrow(parser, context, privateScope);
				parser.report(30, KeywordDescTable[parser.getToken() & 255]);
		}
	}
	function parseImportCallOrMetaExpression(parser, context, privateScope, inNew, inGroup, start) {
		let expr = parseIdentifier(parser, context);
		if (parser.getToken() === 67108877) return parseImportMetaExpression(parser, context, expr, start, privateScope, inGroup, inNew);
		if (inNew) parser.report(144);
		expr = parseImportExpression(parser, context, privateScope, inGroup, start);
		parser.assignable = 2;
		return parseMemberOrUpdateExpression(parser, context, privateScope, expr, inGroup, 0, start);
	}
	function parseImportMetaExpression(parser, context, meta, start, privateScope, inGroup = 0, inNew = 0) {
		const propertyStart = parser.tokenStart;
		const propertyEnd = parser.currentLocation;
		nextToken(parser, context);
		const token = parser.getToken();
		const isPhaseDefer = parser.features & 2 && (token & -0x80000000) === 0 && parser.tokenValue === "defer";
		const isPhaseSource = parser.features & 4 && (token & -0x80000000) === 0 && parser.tokenValue === "source";
		if (isPhaseDefer || isPhaseSource) {
			if (inNew) parser.report(144);
			nextToken(parser, context);
			const expression = parseImportExpression(parser, context, privateScope, inGroup, start, parser.tokenValue);
			parser.assignable = 2;
			return expression;
		}
		if ((context & 2) === 0) throw new ParseError(propertyStart, propertyEnd, 171);
		if (token !== 209031 && parser.tokenValue !== "meta") parser.report(176);
		else if (token & -0x80000000) parser.report(177);
		parser.assignable = 2;
		return parser.finishNode({
			type: "MetaProperty",
			meta,
			property: parseIdentifier(parser, context)
		}, start);
	}
	function parseImportExpression(parser, context, privateScope, inGroup, start, phase = null) {
		consume(parser, context | 32, 67174411);
		if (parser.getToken() === 14) parser.report(145);
		const source = parseExpression(parser, context, privateScope, 1, inGroup, parser.tokenStart);
		let options = null;
		if (parser.getToken() === 18) {
			consume(parser, context, 18);
			if (parser.getToken() !== 16) options = parseExpression(parser, (context | 131072) ^ 131072, privateScope, 1, inGroup, parser.tokenStart);
			consumeOpt(parser, context, 18);
		}
		const node = {
			type: "ImportExpression",
			source,
			options,
			...parser.features & 2 || parser.features & 4 ? { phase } : null
		};
		consume(parser, context, 16);
		return parser.finishNode(node, start);
	}
	function parseImportAttributes(parser, context) {
		if (!consumeOpt(parser, context, 20579)) return [];
		consume(parser, context, 2162700);
		const attributes = [];
		const keysContent = /* @__PURE__ */ new Set();
		while (parser.getToken() !== 0x4010000f) {
			const start = parser.tokenStart;
			const key = parseIdentifierOrStringLiteral(parser, context);
			consume(parser, context, 21);
			const value = parseStringLiteral(parser, context);
			const keyContent = key.type === "Literal" ? key.value : key.name;
			if (keysContent.has(keyContent)) parser.report(147, keyContent);
			keysContent.add(keyContent);
			attributes.push(parser.finishNode({
				type: "ImportAttribute",
				key,
				value
			}, start));
			if (parser.getToken() !== 0x4010000f) consume(parser, context, 18);
		}
		consume(parser, context, 0x4010000f);
		return attributes;
	}
	function parseStringLiteral(parser, context) {
		if (parser.getToken() === 0x8010003) return parseLiteral(parser, context);
		else parser.report(30, KeywordDescTable[parser.getToken() & 255]);
	}
	function parseIdentifierOrStringLiteral(parser, context) {
		if (parser.getToken() === 0x8010003) return parseLiteral(parser, context);
		else if (parser.getToken() & 143360) return parseIdentifier(parser, context);
		else parser.report(30, KeywordDescTable[parser.getToken() & 255]);
	}
	function parseModuleExportName(parser, context) {
		if (parser.getToken() === 0x8010003) {
			if (!parser.tokenValue.isWellFormed()) parser.report(173);
			return parseLiteral(parser, context);
		} else if (parser.getToken() & 143360) return parseIdentifier(parser, context);
		else parser.report(30, KeywordDescTable[parser.getToken() & 255]);
	}
	function parseBigIntLiteral(parser, context) {
		const { tokenRaw, tokenValue, tokenStart } = parser;
		nextToken(parser, context);
		parser.assignable = 2;
		const node = {
			type: "Literal",
			value: tokenValue,
			bigint: String(tokenValue)
		};
		if (parser.options.raw) node.raw = tokenRaw;
		return parser.finishNode(node, tokenStart);
	}
	function parseTemplateLiteral(parser, context) {
		parser.assignable = 2;
		const { tokenValue, tokenRaw, tokenStart } = parser;
		consume(parser, context, 67174409);
		const quasis = [parseTemplateElement(parser, tokenValue, tokenRaw, tokenStart, true)];
		return parser.finishNode({
			type: "TemplateLiteral",
			expressions: [],
			quasis
		}, tokenStart);
	}
	function parseTemplate(parser, context, privateScope) {
		context = (context | 131072) ^ 131072;
		const { tokenValue, tokenRaw, tokenStart } = parser;
		consume(parser, context & -65 | 32, 67174408);
		const quasis = [parseTemplateElement(parser, tokenValue, tokenRaw, tokenStart, false)];
		const expressions = [parseExpressions(parser, context & -65, privateScope, 0, 1, parser.tokenStart)];
		if (parser.getToken() !== 0x4010000f) parser.report(83);
		while (parser.setToken(scanTemplateTail(parser, context), true) !== 67174409) {
			const { tokenValue, tokenRaw, tokenStart } = parser;
			consume(parser, context & -65 | 32, 67174408);
			quasis.push(parseTemplateElement(parser, tokenValue, tokenRaw, tokenStart, false));
			expressions.push(parseExpressions(parser, context, privateScope, 0, 1, parser.tokenStart));
			if (parser.getToken() !== 0x4010000f) parser.report(83);
		}
		{
			const { tokenValue, tokenRaw, tokenStart } = parser;
			consume(parser, context, 67174409);
			quasis.push(parseTemplateElement(parser, tokenValue, tokenRaw, tokenStart, true));
		}
		parser.assignable = 2;
		return parser.finishNode({
			type: "TemplateLiteral",
			expressions,
			quasis
		}, tokenStart);
	}
	function parseTemplateElement(parser, cooked, raw, start, tail) {
		const node = parser.finishNode({
			type: "TemplateElement",
			value: {
				cooked,
				raw
			},
			tail
		}, start);
		const tailSize = tail ? 1 : 2;
		const { ranges } = parser.options;
		if (ranges) {
			if (ranges.start) node.start += 1;
			if (ranges.end) node.end -= tailSize;
			if (ranges.range) {
				node.range[0] += 1;
				node.range[1] -= tailSize;
			}
		}
		if (parser.options.loc) {
			node.loc.start.column += 1;
			node.loc.end.column -= tailSize;
		}
		return node;
	}
	function parseSpreadElement(parser, context, privateScope) {
		const start = parser.tokenStart;
		context = (context | 131072) ^ 131072;
		consume(parser, context | 32, 14);
		const argument = parseExpression(parser, context, privateScope, 1, 0, parser.tokenStart);
		parser.assignable = 1;
		return parser.finishNode({
			type: "SpreadElement",
			argument
		}, start);
	}
	function parseArguments(parser, context, privateScope, inGroup) {
		nextToken(parser, context | 32);
		const args = [];
		if (parser.getToken() === 16) {
			nextToken(parser, context | 64);
			return args;
		}
		while (parser.getToken() !== 16) {
			if (parser.getToken() === 14) args.push(parseSpreadElement(parser, context, privateScope));
			else args.push(parseExpression(parser, context, privateScope, 1, inGroup, parser.tokenStart));
			if (parser.getToken() !== 18) break;
			nextToken(parser, context | 32);
			if (parser.getToken() === 16) break;
		}
		consume(parser, context | 64, 16);
		return args;
	}
	function parseIdentifier(parser, context, allowRegExp = 0) {
		const { tokenValue, tokenStart } = parser;
		nextToken(parser, context | (allowRegExp ? 32 : 0));
		return parser.finishNode({
			type: "Identifier",
			name: tokenValue
		}, tokenStart);
	}
	function parseLiteral(parser, context) {
		const { tokenValue, tokenRaw, tokenStart } = parser;
		if (parser.getToken() === 0x801007d) return parseBigIntLiteral(parser, context);
		const node = {
			type: "Literal",
			value: tokenValue
		};
		if (parser.options.raw) node.raw = tokenRaw;
		nextToken(parser, context);
		parser.assignable = 2;
		return parser.finishNode(node, tokenStart);
	}
	function parseNullOrTrueOrFalseLiteral(parser, context) {
		const start = parser.tokenStart;
		const raw = KeywordDescTable[parser.getToken() & 255];
		const node = {
			type: "Literal",
			value: parser.getToken() === 86023 ? null : raw === "true"
		};
		if (parser.options.raw) node.raw = raw;
		nextToken(parser, context);
		parser.assignable = 2;
		return parser.finishNode(node, start);
	}
	function parseThisExpression(parser, context) {
		const { tokenStart } = parser;
		nextToken(parser, context);
		parser.assignable = 2;
		return parser.finishNode({ type: "ThisExpression" }, tokenStart);
	}
	function parseFunctionDeclaration(parser, context, scope, privateScope, allowGen, flags, isAsync, start, origin = 0) {
		nextToken(parser, context | 32);
		const isGenerator = allowGen ? optionalBit(parser, context, 8391476) : 0;
		let id = null;
		let funcNameToken;
		let functionScope = scope ? parser.createScope() : void 0;
		if (parser.getToken() === 67174411) {
			if ((flags & 1) === 0) parser.report(39, "Function");
		} else {
			const kind = origin & 4 && ((context & 8) === 0 || (context & 2) === 0) ? 4 : 64 | (isAsync ? 1024 : 0) | (isGenerator ? 1024 : 0);
			validateFunctionName(parser, context, parser.getToken());
			if (scope) {
				scope.addVarOrBlock(context, parser.tokenValue, kind, parser.tokenStart, parser.currentLocation, origin);
				functionScope = functionScope?.createChildScope(128);
				if (flags) {
					if (flags & 2) parser.declareUnboundVariable(parser.tokenValue);
				}
			}
			funcNameToken = parser.getToken();
			if (parser.getToken() & 143360) id = parseIdentifier(parser, context);
			else parser.report(30, KeywordDescTable[parser.getToken() & 255]);
		}
		{
			const modifierFlags = 28416;
			context = (context | modifierFlags) ^ modifierFlags | 65536 | (isAsync ? 2048 : 0) | (isGenerator ? 1024 : 0) | (isGenerator ? 0 : 262144);
		}
		functionScope = functionScope?.createChildScope(256);
		const params = parseFormalParametersOrFormalList(parser, (context | 8192) & -524289, functionScope, privateScope, 0, 1);
		const modifierFlags = 524428;
		const body = parseFunctionBody(parser, (context | modifierFlags) ^ modifierFlags | 36864, functionScope?.createChildScope(64), privateScope, funcNameToken, functionScope, 8);
		return parser.finishNode({
			type: "FunctionDeclaration",
			id,
			params,
			body,
			async: isAsync === 1,
			generator: isGenerator === 1
		}, start);
	}
	function parseFunctionExpression(parser, context, privateScope, isAsync, inGroup, start) {
		nextToken(parser, context | 32);
		const isGenerator = optionalBit(parser, context, 8391476);
		const generatorAndAsyncFlags = (isAsync ? 2048 : 0) | (isGenerator ? 1024 : 0);
		let id = null;
		let funcNameToken;
		let scope = parser.createScopeIfLexical();
		const modifierFlags = 552704;
		if (parser.getToken() & 143360) {
			validateFunctionName(parser, (context | modifierFlags) ^ modifierFlags | generatorAndAsyncFlags, parser.getToken());
			scope = scope?.createChildScope(128);
			funcNameToken = parser.getToken();
			id = parseIdentifier(parser, context);
		}
		context = (context | modifierFlags) ^ modifierFlags | 65536 | generatorAndAsyncFlags | (isGenerator ? 0 : 262144);
		scope = scope?.createChildScope(256);
		const params = parseFormalParametersOrFormalList(parser, (context | 8192) & -524289, scope, privateScope, inGroup, 1);
		const body = parseFunctionBody(parser, context & -131229 | 36864, scope?.createChildScope(64), privateScope, funcNameToken, scope);
		parser.assignable = 2;
		return parser.finishNode({
			type: "FunctionExpression",
			id,
			params,
			body,
			async: isAsync === 1,
			generator: isGenerator === 1
		}, start);
	}
	function parseArrayLiteral(parser, context, privateScope, skipInitializer, inGroup) {
		const expr = parseArrayExpressionOrPattern(parser, context, void 0, privateScope, skipInitializer, inGroup, 0, 2);
		if (parser.destructible & 64) parser.report(63);
		if (parser.destructible & 8) parser.report(62);
		return expr;
	}
	function parseArrayExpressionOrPattern(parser, context, scope, privateScope, skipInitializer, inGroup, isPattern, kind, origin = 0) {
		const { tokenStart: start } = parser;
		nextToken(parser, context | 32);
		const elements = [];
		let destructible = 0;
		context = (context | 131072) ^ 131072;
		while (parser.getToken() !== 20) if (consumeOpt(parser, context | 32, 18)) elements.push(null);
		else {
			let left;
			const { tokenStart, tokenValue, currentLocation } = parser;
			const token = parser.getToken();
			if (token & 143360) {
				left = parsePrimaryExpression(parser, context, privateScope, kind, 0, 1, inGroup, 1, tokenStart);
				if (parser.getToken() === 0x4040001b) {
					if (parser.assignable & 2) parser.report(26);
					nextToken(parser, context | 32);
					scope?.addVarOrBlock(context, tokenValue, kind, tokenStart, currentLocation, origin);
					const right = parseExpression(parser, context, privateScope, 1, inGroup, parser.tokenStart);
					left = parser.finishNode(isPattern ? {
						type: "AssignmentPattern",
						left,
						right
					} : {
						type: "AssignmentExpression",
						operator: "=",
						left,
						right
					}, tokenStart);
					destructible |= (parser.destructible & 256 ? 256 : 0) | (parser.destructible & 128 ? 128 : 0);
				} else if (parser.getToken() === 18 || parser.getToken() === 20) {
					if (parser.assignable & 2) destructible |= 16;
					else scope?.addVarOrBlock(context, tokenValue, kind, tokenStart, currentLocation, origin);
					destructible |= (parser.destructible & 256 ? 256 : 0) | (parser.destructible & 128 ? 128 : 0);
				} else {
					destructible |= kind & 1 ? 32 : (kind & 2) === 0 ? 16 : 0;
					left = parseMemberOrUpdateExpression(parser, context, privateScope, left, inGroup, 0, tokenStart);
					if (parser.getToken() !== 18 && parser.getToken() !== 20) {
						if (parser.getToken() !== 0x4040001b) destructible |= 16;
						left = parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, tokenStart, left);
					} else if (parser.getToken() !== 0x4040001b) destructible |= parser.assignable & 1 ? 32 : 16;
				}
			} else if (token & 2097152) {
				left = parser.getToken() === 2162700 ? parseObjectLiteralOrPattern(parser, context, scope, privateScope, 0, inGroup, isPattern, kind, origin) : parseArrayExpressionOrPattern(parser, context, scope, privateScope, 0, inGroup, isPattern, kind, origin);
				destructible |= parser.destructible;
				parser.assignable = parser.destructible & 16 ? 2 : 1;
				if (parser.getToken() === 18 || parser.getToken() === 20) {
					if (parser.assignable & 2) destructible |= 16;
				} else if (parser.destructible & 8) parser.report(71);
				else {
					left = parseMemberOrUpdateExpression(parser, context, privateScope, left, inGroup, 0, tokenStart);
					destructible = parser.assignable & 2 ? 16 : 0;
					if (parser.getToken() !== 18 && parser.getToken() !== 20) left = parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, tokenStart, left);
					else if (parser.getToken() !== 0x4040001b) destructible |= parser.assignable & 1 ? 32 : 16;
				}
			} else if (token === 14) {
				left = parseSpreadOrRestElement(parser, context, scope, privateScope, 20, kind, 0, inGroup, isPattern, origin);
				destructible |= parser.destructible;
				if (parser.getToken() !== 18 && parser.getToken() !== 20) parser.report(30, KeywordDescTable[parser.getToken() & 255]);
			} else {
				left = parseLeftHandSideExpression(parser, context, privateScope, 1, 0, 1);
				if (parser.getToken() !== 18 && parser.getToken() !== 20) {
					left = parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, tokenStart, left);
					if ((kind & 3) === 0 && token === 67174411) destructible |= 16;
				} else if (parser.assignable & 2) destructible |= 16;
				else if (token === 67174411) destructible |= parser.assignable & 1 && kind & 3 ? 32 : 16;
			}
			elements.push(left);
			if (consumeOpt(parser, context | 32, 18)) {
				if (parser.getToken() === 20) break;
			} else break;
		}
		consume(parser, context, 20);
		const node = parser.finishNode({
			type: isPattern ? "ArrayPattern" : "ArrayExpression",
			elements
		}, start);
		if (!skipInitializer && parser.getToken() & 4194304) return parseArrayOrObjectAssignmentPattern(parser, context, privateScope, destructible, inGroup, isPattern, start, node);
		parser.destructible = destructible;
		return node;
	}
	function parseArrayOrObjectAssignmentPattern(parser, context, privateScope, destructible, inGroup, isPattern, start, node) {
		if (parser.getToken() !== 0x4040001b) parser.report(26);
		nextToken(parser, context | 32);
		if (destructible & 16) parser.report(26);
		if (!isPattern) reinterpretToPattern(parser, node);
		const { tokenStart } = parser;
		const right = parseExpression(parser, context, privateScope, 1, inGroup, tokenStart);
		parser.destructible = (destructible | 72) ^ 72 | (parser.destructible & 128 ? 128 : 0) | (parser.destructible & 256 ? 256 : 0);
		return parser.finishNode(isPattern ? {
			type: "AssignmentPattern",
			left: node,
			right
		} : {
			type: "AssignmentExpression",
			left: node,
			operator: "=",
			right
		}, start);
	}
	function parseSpreadOrRestElement(parser, context, scope, privateScope, closingToken, kind, isAsync, inGroup, isPattern, origin = 0) {
		const { tokenStart: start } = parser;
		nextToken(parser, context | 32);
		let argument = null;
		let destructible = 0;
		const { tokenValue, tokenStart, currentLocation } = parser;
		let token = parser.getToken();
		if (token & 143360) {
			parser.assignable = 1;
			argument = parsePrimaryExpression(parser, context, privateScope, kind, 0, 1, inGroup, 1, tokenStart);
			token = parser.getToken();
			argument = parseMemberOrUpdateExpression(parser, context, privateScope, argument, inGroup, 0, tokenStart);
			if (parser.getToken() !== 18 && parser.getToken() !== closingToken) {
				if (parser.assignable & 2 && parser.getToken() === 0x4040001b) parser.report(71);
				destructible |= 16;
				argument = parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, tokenStart, argument);
			}
			if (parser.assignable & 2) destructible |= 16;
			else if (token === closingToken || token === 18) scope?.addVarOrBlock(context, tokenValue, kind, tokenStart, currentLocation, origin);
			else destructible |= 32;
			destructible |= parser.destructible & 128 ? 128 : 0;
		} else if (token === closingToken) parser.report(41);
		else if (token & 2097152) {
			argument = parser.getToken() === 2162700 ? parseObjectLiteralOrPattern(parser, context, scope, privateScope, 1, inGroup, isPattern, kind, origin) : parseArrayExpressionOrPattern(parser, context, scope, privateScope, 1, inGroup, isPattern, kind, origin);
			token = parser.getToken();
			if (token !== 0x4040001b && token !== closingToken && token !== 18) {
				if (parser.destructible & 8) parser.report(71);
				argument = parseMemberOrUpdateExpression(parser, context, privateScope, argument, inGroup, 0, tokenStart);
				destructible |= parser.assignable & 1 ? 0 : 16;
				if ((parser.getToken() & 4194304) === 4194304) {
					if (parser.getToken() !== 0x4040001b) destructible |= 16;
					argument = parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, tokenStart, argument);
				} else {
					if ((parser.getToken() & 8388608) === 8388608) argument = parseBinaryExpression(parser, context, privateScope, 1, tokenStart, 4, token, argument);
					if (consumeOpt(parser, context | 32, 22)) argument = parseConditionalExpression(parser, context, privateScope, argument, tokenStart);
					destructible |= parser.assignable & 1 ? 32 : 16;
				}
			} else destructible |= closingToken === 0x4010000f && token !== 0x4040001b ? 16 : parser.destructible;
		} else {
			destructible |= 32;
			argument = parseLeftHandSideExpression(parser, context, privateScope, 1, inGroup, 1);
			const { tokenStart } = parser;
			const token = parser.getToken();
			if (token === 0x4040001b) {
				if (parser.assignable & 2) parser.report(26);
				argument = parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, tokenStart, argument);
				destructible |= 16;
			} else {
				if (token === 18) destructible |= 16;
				else if (token !== closingToken) argument = parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, tokenStart, argument);
				destructible |= parser.assignable & 1 ? 32 : 16;
			}
			parser.destructible = destructible;
			if (parser.getToken() !== closingToken && parser.getToken() !== 18) parser.report(163);
			return parser.finishNode({
				type: isPattern ? "RestElement" : "SpreadElement",
				argument
			}, start);
		}
		if (parser.getToken() !== closingToken) {
			if (kind & 1) destructible |= isAsync ? 16 : 32;
			if (consumeOpt(parser, context | 32, 0x4040001b)) {
				if (destructible & 16) parser.report(26);
				reinterpretToPattern(parser, argument);
				const right = parseExpression(parser, context, privateScope, 1, inGroup, parser.tokenStart);
				argument = parser.finishNode(isPattern ? {
					type: "AssignmentPattern",
					left: argument,
					right
				} : {
					type: "AssignmentExpression",
					left: argument,
					operator: "=",
					right
				}, tokenStart);
				destructible = 16;
			} else destructible |= 16;
		}
		parser.destructible = destructible;
		return parser.finishNode({
			type: isPattern ? "RestElement" : "SpreadElement",
			argument
		}, start);
	}
	function parseMethodDefinition(parser, context, privateScope, kind, inGroup, start) {
		const modifierFlags = 11264 | ((kind & 64) === 0 ? 16896 : 0);
		context = (context | modifierFlags) ^ modifierFlags | (kind & 8 ? 1024 : 0) | (kind & 16 ? 2048 : 0) | (kind & 64 ? 16384 : 0) | 98560;
		let scope = parser.createScopeIfLexical(256);
		const params = parseMethodFormals(parser, (context | 8192) & -524289, scope, privateScope, kind, 1, inGroup);
		scope = scope?.createChildScope(64);
		const body = parseFunctionBody(parser, context & -655373 | 36864, scope, privateScope, void 0, scope?.parent);
		return parser.finishNode({
			type: "FunctionExpression",
			params,
			body,
			async: (kind & 16) > 0,
			generator: (kind & 8) > 0,
			id: null
		}, start);
	}
	function parseObjectLiteral(parser, context, privateScope, skipInitializer, inGroup) {
		const expr = parseObjectLiteralOrPattern(parser, context, void 0, privateScope, skipInitializer, inGroup, 0, 2);
		if (parser.destructible & 64) parser.report(63);
		if (parser.destructible & 8) parser.report(62);
		return expr;
	}
	function parseObjectLiteralOrPattern(parser, context, scope, privateScope, skipInitializer, inGroup, isPattern, kind, origin = 0) {
		const { tokenStart: start } = parser;
		nextToken(parser, context);
		const properties = [];
		let destructible = 0;
		let prototypeCount = 0;
		context = (context | 131072) ^ 131072;
		while (parser.getToken() !== 0x4010000f) {
			const { tokenValue, tokenStart, currentLocation } = parser;
			const token = parser.getToken();
			if (token === 14) properties.push(parseSpreadOrRestElement(parser, context, scope, privateScope, 0x4010000f, kind, 0, inGroup, isPattern, origin));
			else {
				let state = 0;
				let key = null;
				let value;
				if (parser.getToken() & 143360 || parser.getToken() === -0x7fffff87 || parser.getToken() === -0x7fffff86) {
					if (parser.getToken() === -0x7fffff86) destructible |= 16;
					key = parseIdentifier(parser, context);
					if (parser.getToken() === 18 || parser.getToken() === 0x4010000f || parser.getToken() === 0x4040001b) {
						state |= 4;
						if (context & 1 && (token & 537079808) === 537079808) destructible |= 16;
						else validateBindingIdentifier(parser, context, kind, token, 0);
						scope?.addVarOrBlock(context, tokenValue, kind, tokenStart, currentLocation, origin);
						if (consumeOpt(parser, context | 32, 0x4040001b)) {
							destructible |= 8;
							const right = parseExpression(parser, context, privateScope, 1, inGroup, parser.tokenStart);
							destructible |= (parser.destructible & 256 ? 256 : 0) | (parser.destructible & 128 ? 128 : 0);
							value = parser.finishNode({
								type: "AssignmentPattern",
								left: parser.cloneIdentifier(key),
								right
							}, tokenStart);
						} else {
							destructible |= ((token & 255) === 110 ? 128 : 0) | (token === -0x7fffff87 ? 16 : 0);
							value = parser.cloneIdentifier(key);
						}
					} else if (consumeOpt(parser, context | 32, 21)) {
						const { tokenStart, currentLocation } = parser;
						if (tokenValue === "__proto__") prototypeCount++;
						if (parser.getToken() & 143360) {
							const tokenAfterColon = parser.getToken();
							const valueAfterColon = parser.tokenValue;
							value = parsePrimaryExpression(parser, context, privateScope, kind, 0, 1, inGroup, 1, tokenStart);
							const token = parser.getToken();
							value = parseMemberOrUpdateExpression(parser, context, privateScope, value, inGroup, 0, tokenStart);
							if (parser.getToken() === 18 || parser.getToken() === 0x4010000f) {
								if (token === 0x4040001b || token === 0x4010000f || token === 18) {
									destructible |= parser.destructible & 128 ? 128 : 0;
									if (parser.assignable & 2) destructible |= 16;
									else if ((tokenAfterColon & 143360) === 143360) scope?.addVarOrBlock(context, valueAfterColon, kind, tokenStart, currentLocation, origin);
								} else destructible |= parser.assignable & 1 ? 32 : 16;
							} else if ((parser.getToken() & 4194304) === 4194304) {
								if (parser.assignable & 2) destructible |= 16;
								else if (token !== 0x4040001b) destructible |= 32;
								else scope?.addVarOrBlock(context, valueAfterColon, kind, tokenStart, currentLocation, origin);
								value = parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, tokenStart, value);
							} else {
								destructible |= 16;
								if ((parser.getToken() & 8388608) === 8388608) value = parseBinaryExpression(parser, context, privateScope, 1, tokenStart, 4, token, value);
								if (consumeOpt(parser, context | 32, 22)) value = parseConditionalExpression(parser, context, privateScope, value, tokenStart);
							}
						} else if ((parser.getToken() & 2097152) === 2097152) {
							value = parser.getToken() === 69271571 ? parseArrayExpressionOrPattern(parser, context, scope, privateScope, 0, inGroup, isPattern, kind, origin) : parseObjectLiteralOrPattern(parser, context, scope, privateScope, 0, inGroup, isPattern, kind, origin);
							destructible = parser.destructible;
							parser.assignable = destructible & 16 ? 2 : 1;
							if (parser.getToken() === 18 || parser.getToken() === 0x4010000f) {
								if (parser.assignable & 2) destructible |= 16;
							} else if (parser.destructible & 8) parser.report(71);
							else {
								value = parseMemberOrUpdateExpression(parser, context, privateScope, value, inGroup, 0, tokenStart);
								destructible = parser.assignable & 2 ? 16 : 0;
								if ((parser.getToken() & 4194304) === 4194304) value = parseAssignmentExpressionOrPattern(parser, context, privateScope, inGroup, isPattern, tokenStart, value);
								else {
									if ((parser.getToken() & 8388608) === 8388608) value = parseBinaryExpression(parser, context, privateScope, 1, tokenStart, 4, token, value);
									if (consumeOpt(parser, context | 32, 22)) value = parseConditionalExpression(parser, context, privateScope, value, tokenStart);
									destructible |= parser.assignable & 1 ? 32 : 16;
								}
							}
						} else {
							value = parseLeftHandSideExpression(parser, context, privateScope, 1, inGroup, 1);
							destructible |= parser.assignable & 1 ? 32 : 16;
							if (parser.getToken() === 18 || parser.getToken() === 0x4010000f) {
								if (parser.assignable & 2) destructible |= 16;
							} else {
								value = parseMemberOrUpdateExpression(parser, context, privateScope, value, inGroup, 0, tokenStart);
								destructible = parser.assignable & 2 ? 16 : 0;
								if (parser.getToken() !== 18 && token !== 0x4010000f) {
									if (parser.getToken() !== 0x4040001b) destructible |= 16;
									value = parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, tokenStart, value);
								}
							}
						}
					} else if (parser.getToken() === 69271571) {
						destructible |= 16;
						if (token === 209005) state |= 16;
						state |= (token === 209008 ? 256 : token === 209009 ? 512 : 1) | 2;
						key = parseComputedPropertyName(parser, context, privateScope, inGroup);
						destructible |= parser.assignable;
						value = parseMethodDefinition(parser, context, privateScope, state, inGroup, parser.tokenStart);
					} else if (parser.getToken() & 143360) {
						destructible |= 16;
						if (token === -0x7fffff87) parser.report(95);
						if (token === 209005) {
							if (parser.flags & 1) parser.report(134);
							state |= 17;
						} else if (token === 209008) state |= 256;
						else if (token === 209009) state |= 512;
						else parser.report(0);
						key = parseIdentifier(parser, context);
						value = parseMethodDefinition(parser, context, privateScope, state, inGroup, parser.tokenStart);
					} else if (parser.getToken() === 67174411) {
						destructible |= 16;
						state |= 1;
						value = parseMethodDefinition(parser, context, privateScope, state, inGroup, parser.tokenStart);
					} else if (parser.getToken() === 8391476) {
						destructible |= 16;
						if (token === 209008) parser.report(42);
						else if (token === 209009) parser.report(43);
						else if (token !== 209005) parser.report(30, KeywordDescTable[52]);
						nextToken(parser, context);
						state |= 9 | (token === 209005 ? 16 : 0);
						if (parser.getToken() & 143360) key = parseIdentifier(parser, context);
						else if ((parser.getToken() & 0x8000000) === 0x8000000) key = parseLiteral(parser, context);
						else if (parser.getToken() === 69271571) {
							state |= 2;
							key = parseComputedPropertyName(parser, context, privateScope, inGroup);
							destructible |= parser.assignable;
						} else parser.report(30, KeywordDescTable[parser.getToken() & 255]);
						value = parseMethodDefinition(parser, context, privateScope, state, inGroup, parser.tokenStart);
					} else if ((parser.getToken() & 0x8000000) === 0x8000000) {
						if (token === 209005) state |= 16;
						state |= token === 209008 ? 256 : token === 209009 ? 512 : 1;
						destructible |= 16;
						key = parseLiteral(parser, context);
						value = parseMethodDefinition(parser, context, privateScope, state, inGroup, parser.tokenStart);
					} else parser.report(135);
				} else if ((parser.getToken() & 0x8000000) === 0x8000000) {
					key = parseLiteral(parser, context);
					if (parser.getToken() === 21) {
						consume(parser, context | 32, 21);
						const { tokenStart } = parser;
						if (tokenValue === "__proto__") prototypeCount++;
						if (parser.getToken() & 143360) {
							value = parsePrimaryExpression(parser, context, privateScope, kind, 0, 1, inGroup, 1, tokenStart);
							const { tokenValue: valueAfterColon, tokenStart: start, currentLocation } = parser;
							const token = parser.getToken();
							value = parseMemberOrUpdateExpression(parser, context, privateScope, value, inGroup, 0, tokenStart);
							if (parser.getToken() === 18 || parser.getToken() === 0x4010000f) {
								if (token === 0x4040001b || token === 0x4010000f || token === 18) {
									if (parser.assignable & 2) destructible |= 16;
									else scope?.addVarOrBlock(context, valueAfterColon, kind, start, currentLocation, origin);
								} else destructible |= parser.assignable & 1 ? 32 : 16;
							} else if (parser.getToken() === 0x4040001b) {
								if (parser.assignable & 2) destructible |= 16;
								value = parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, tokenStart, value);
							} else {
								destructible |= 16;
								value = parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, tokenStart, value);
							}
						} else if ((parser.getToken() & 2097152) === 2097152) {
							value = parser.getToken() === 69271571 ? parseArrayExpressionOrPattern(parser, context, scope, privateScope, 0, inGroup, isPattern, kind, origin) : parseObjectLiteralOrPattern(parser, context, scope, privateScope, 0, inGroup, isPattern, kind, origin);
							destructible = parser.destructible;
							parser.assignable = destructible & 16 ? 2 : 1;
							if (parser.getToken() === 18 || parser.getToken() === 0x4010000f) {
								if (parser.assignable & 2) destructible |= 16;
							} else if ((parser.destructible & 8) !== 8) {
								value = parseMemberOrUpdateExpression(parser, context, privateScope, value, inGroup, 0, tokenStart);
								destructible = parser.assignable & 2 ? 16 : 0;
								if ((parser.getToken() & 4194304) === 4194304) value = parseAssignmentExpressionOrPattern(parser, context, privateScope, inGroup, isPattern, tokenStart, value);
								else {
									if ((parser.getToken() & 8388608) === 8388608) value = parseBinaryExpression(parser, context, privateScope, 1, tokenStart, 4, token, value);
									if (consumeOpt(parser, context | 32, 22)) value = parseConditionalExpression(parser, context, privateScope, value, tokenStart);
									destructible |= parser.assignable & 1 ? 32 : 16;
								}
							}
						} else {
							value = parseLeftHandSideExpression(parser, context, privateScope, 1, 0, 1);
							destructible |= parser.assignable & 1 ? 32 : 16;
							if (parser.getToken() === 18 || parser.getToken() === 0x4010000f) {
								if (parser.assignable & 2) destructible |= 16;
							} else {
								value = parseMemberOrUpdateExpression(parser, context, privateScope, value, inGroup, 0, tokenStart);
								destructible = parser.assignable & 1 ? 0 : 16;
								if (parser.getToken() !== 18 && parser.getToken() !== 0x4010000f) {
									if (parser.getToken() !== 0x4040001b) destructible |= 16;
									value = parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, tokenStart, value);
								}
							}
						}
					} else if (parser.getToken() === 67174411) {
						state |= 1;
						value = parseMethodDefinition(parser, context, privateScope, state, inGroup, parser.tokenStart);
						destructible = 16;
					} else parser.report(136);
				} else if (parser.getToken() === 69271571) {
					key = parseComputedPropertyName(parser, context, privateScope, inGroup);
					destructible |= parser.destructible & 256 ? 256 : 0;
					state |= 2;
					if (parser.getToken() === 21) {
						nextToken(parser, context | 32);
						const { tokenStart, tokenValue, currentLocation } = parser;
						const tokenAfterColon = parser.getToken();
						if (parser.getToken() & 143360) {
							value = parsePrimaryExpression(parser, context, privateScope, kind, 0, 1, inGroup, 1, tokenStart);
							const token = parser.getToken();
							value = parseMemberOrUpdateExpression(parser, context, privateScope, value, inGroup, 0, tokenStart);
							if ((parser.getToken() & 4194304) === 4194304) {
								destructible |= parser.assignable & 1 ? token === 0x4040001b ? 0 : 32 : 16;
								value = parseAssignmentExpressionOrPattern(parser, context, privateScope, inGroup, isPattern, tokenStart, value);
							} else if (parser.getToken() === 18 || parser.getToken() === 0x4010000f) {
								if (token === 0x4040001b || token === 0x4010000f || token === 18) {
									if (parser.assignable & 2) destructible |= 16;
									else if ((tokenAfterColon & 143360) === 143360) scope?.addVarOrBlock(context, tokenValue, kind, tokenStart, currentLocation, origin);
								} else destructible |= parser.assignable & 1 ? 32 : 16;
							} else {
								destructible |= 16;
								value = parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, tokenStart, value);
							}
						} else if ((parser.getToken() & 2097152) === 2097152) {
							value = parser.getToken() === 69271571 ? parseArrayExpressionOrPattern(parser, context, scope, privateScope, 0, inGroup, isPattern, kind, origin) : parseObjectLiteralOrPattern(parser, context, scope, privateScope, 0, inGroup, isPattern, kind, origin);
							destructible = parser.destructible;
							parser.assignable = destructible & 16 ? 2 : 1;
							if (parser.getToken() === 18 || parser.getToken() === 0x4010000f) {
								if (parser.assignable & 2) destructible |= 16;
							} else if (destructible & 8) parser.report(62);
							else {
								value = parseMemberOrUpdateExpression(parser, context, privateScope, value, inGroup, 0, tokenStart);
								destructible = parser.assignable & 2 ? destructible | 16 : 0;
								if ((parser.getToken() & 4194304) === 4194304) {
									if (parser.getToken() !== 0x4040001b) destructible |= 16;
									value = parseAssignmentExpressionOrPattern(parser, context, privateScope, inGroup, isPattern, tokenStart, value);
								} else {
									if ((parser.getToken() & 8388608) === 8388608) value = parseBinaryExpression(parser, context, privateScope, 1, tokenStart, 4, token, value);
									if (consumeOpt(parser, context | 32, 22)) value = parseConditionalExpression(parser, context, privateScope, value, tokenStart);
									destructible |= parser.assignable & 1 ? 32 : 16;
								}
							}
						} else {
							value = parseLeftHandSideExpression(parser, context, privateScope, 1, 0, 1);
							destructible |= parser.assignable & 1 ? 32 : 16;
							if (parser.getToken() === 18 || parser.getToken() === 0x4010000f) {
								if (parser.assignable & 2) destructible |= 16;
							} else {
								value = parseMemberOrUpdateExpression(parser, context, privateScope, value, inGroup, 0, tokenStart);
								destructible = parser.assignable & 1 ? 0 : 16;
								if (parser.getToken() !== 18 && parser.getToken() !== 0x4010000f) {
									if (parser.getToken() !== 0x4040001b) destructible |= 16;
									value = parseAssignmentExpression(parser, context, privateScope, inGroup, isPattern, tokenStart, value);
								}
							}
						}
					} else if (parser.getToken() === 67174411) {
						state |= 1;
						value = parseMethodDefinition(parser, context, privateScope, state, inGroup, parser.tokenStart);
						destructible = 16;
					} else parser.report(44);
				} else if (token === 8391476) {
					consume(parser, context | 32, 8391476);
					state |= 8;
					if (parser.getToken() & 143360) {
						const token = parser.getToken();
						key = parseIdentifier(parser, context);
						state |= 1;
						if (parser.getToken() === 67174411) {
							destructible |= 16;
							value = parseMethodDefinition(parser, context, privateScope, state, inGroup, parser.tokenStart);
						} else throw new ParseError(parser.tokenStart, parser.currentLocation, token === 209005 ? 46 : token === 209008 || parser.getToken() === 209009 ? 45 : 47, KeywordDescTable[token & 255]);
					} else if ((parser.getToken() & 0x8000000) === 0x8000000) {
						destructible |= 16;
						key = parseLiteral(parser, context);
						state |= 1;
						value = parseMethodDefinition(parser, context, privateScope, state, inGroup, parser.tokenStart);
					} else if (parser.getToken() === 69271571) {
						destructible |= 16;
						state |= 3;
						key = parseComputedPropertyName(parser, context, privateScope, inGroup);
						value = parseMethodDefinition(parser, context, privateScope, state, inGroup, parser.tokenStart);
					} else parser.report(128);
				} else parser.report(30, KeywordDescTable[token & 255]);
				destructible |= parser.destructible & 128 ? 128 : 0;
				parser.destructible = destructible;
				properties.push(parser.finishNode({
					type: "Property",
					key,
					value,
					kind: !(state & 768) ? "init" : state & 512 ? "set" : "get",
					computed: (state & 2) > 0,
					method: (state & 1) > 0,
					shorthand: (state & 4) > 0
				}, tokenStart));
			}
			destructible |= parser.destructible;
			if (parser.getToken() !== 18) break;
			nextToken(parser, context);
		}
		consume(parser, context, 0x4010000f);
		if (prototypeCount > 1) destructible |= 64;
		const node = parser.finishNode({
			type: isPattern ? "ObjectPattern" : "ObjectExpression",
			properties
		}, start);
		if (!skipInitializer && parser.getToken() & 4194304) return parseArrayOrObjectAssignmentPattern(parser, context, privateScope, destructible, inGroup, isPattern, start, node);
		parser.destructible = destructible;
		return node;
	}
	function parseMethodFormals(parser, context, scope, privateScope, kind, type, inGroup) {
		consume(parser, context, 67174411);
		const params = [];
		parser.flags = (parser.flags | 128) ^ 128;
		parser.strictReservedRange = null;
		parser.firstAwaitLocation = null;
		parser.firstYieldLocation = null;
		if (parser.getToken() === 16) {
			if (kind & 512) parser.report(37, "Setter", "one", "");
			nextToken(parser, context);
			return params;
		}
		if (kind & 256) parser.report(37, "Getter", "no", "s");
		if (kind & 512 && parser.getToken() === 14) parser.report(38);
		context = (context | 131072) ^ 131072;
		let setterArgs = 0;
		let isNonSimpleParameterList = 0;
		while (parser.getToken() !== 18) {
			let left = null;
			const { tokenStart } = parser;
			if (parser.getToken() & 143360) {
				if ((context & 1) === 0) {
					if ((parser.getToken() & 36864) === 36864) {
						parser.flags |= 256;
						parser.strictReservedRange ??= [tokenStart, parser.currentLocation];
					}
					if ((parser.getToken() & 537079808) === 537079808) parser.flags |= 512;
				}
				left = parseAndClassifyIdentifier(parser, context, scope, kind | 1);
			} else {
				if (parser.getToken() === 2162700) left = parseObjectLiteralOrPattern(parser, context, scope, privateScope, 1, inGroup, 1, type);
				else if (parser.getToken() === 69271571) left = parseArrayExpressionOrPattern(parser, context, scope, privateScope, 1, inGroup, 1, type);
				else if (parser.getToken() === 14) left = parseSpreadOrRestElement(parser, context, scope, privateScope, 16, type, 0, inGroup, 1);
				isNonSimpleParameterList = 1;
				if (parser.destructible & 48) parser.report(50);
			}
			if (parser.getToken() === 0x4040001b) {
				nextToken(parser, context | 32);
				isNonSimpleParameterList = 1;
				const right = parseExpression(parser, context, privateScope, 1, 0, parser.tokenStart);
				left = parser.finishNode({
					type: "AssignmentPattern",
					left,
					right
				}, tokenStart);
			}
			setterArgs++;
			params.push(left);
			if (!consumeOpt(parser, context, 18)) break;
			if (parser.getToken() === 16) break;
		}
		if (kind & 512 && setterArgs !== 1) parser.report(37, "Setter", "one", "");
		scope?.reportScopeError();
		if (isNonSimpleParameterList) parser.flags |= 128;
		consume(parser, context, 16);
		return params;
	}
	function parseComputedPropertyName(parser, context, privateScope, inGroup) {
		nextToken(parser, context | 32);
		const key = parseExpression(parser, (context | 131072) ^ 131072, privateScope, 1, inGroup, parser.tokenStart);
		consume(parser, context, 20);
		return key;
	}
	function parseParenthesizedExpression(parser, context, privateScope, canAssign, kind, start, origin) {
		parser.flags = (parser.flags | 128) ^ 128;
		const parenthesesStart = parser.tokenStart;
		nextToken(parser, context | 262176);
		const scope = parser.createScopeIfLexical()?.createChildScope(512);
		context = (context | 131072) ^ 131072;
		if (consumeOpt(parser, context, 16)) return parseParenthesizedArrow(parser, context, scope, privateScope, [], canAssign, 0, start, origin);
		let destructible = 0;
		const previousAwaitYield = parser.destructible & 384;
		parser.destructible &= -385;
		const previousFirstAwaitLocation = parser.firstAwaitLocation;
		parser.firstAwaitLocation = null;
		const previousFirstYieldLocation = parser.firstYieldLocation;
		parser.firstYieldLocation = null;
		let expr;
		let expressions = [];
		let isSequence = 0;
		let isNonSimpleParameterList = 0;
		let hasStrictReserved = 0;
		const tokenAfterParenthesesStart = parser.tokenStart;
		parser.assignable = 1;
		while (parser.getToken() !== 16) {
			const { tokenStart, currentLocation } = parser;
			const token = parser.getToken();
			if (token & 143360) {
				scope?.addBlockName(context, parser.tokenValue, 1, tokenStart, currentLocation);
				if ((token & 537079808) === 537079808) isNonSimpleParameterList = 1;
				else if ((token & 36864) === 36864) hasStrictReserved = 1;
				expr = parsePrimaryExpression(parser, context, privateScope, kind, 0, 1, 1, 1, tokenStart, 0);
				if (parser.getToken() === 16 || parser.getToken() === 18) {
					if (parser.assignable & 2) {
						destructible |= 16;
						isNonSimpleParameterList = 1;
					}
				} else {
					if (parser.getToken() === 0x4040001b) isNonSimpleParameterList = 1;
					else destructible |= 16;
					expr = parseMemberOrUpdateExpression(parser, context, privateScope, expr, 1, 0, tokenStart);
					if (parser.getToken() !== 16 && parser.getToken() !== 18) expr = parseAssignmentExpression(parser, context, privateScope, 1, 0, tokenStart, expr);
				}
			} else if ((token & 2097152) === 2097152) {
				expr = token === 2162700 ? parseObjectLiteralOrPattern(parser, context | 262144, scope, privateScope, 0, 1, 0, kind) : parseArrayExpressionOrPattern(parser, context | 262144, scope, privateScope, 0, 1, 0, kind);
				destructible |= parser.destructible;
				isNonSimpleParameterList = 1;
				parser.assignable = 2;
				if (parser.getToken() !== 16 && parser.getToken() !== 18) {
					if (destructible & 8) parser.report(124);
					expr = parseMemberOrUpdateExpression(parser, context, privateScope, expr, 0, 0, tokenStart);
					destructible |= 16;
					if (parser.getToken() !== 16 && parser.getToken() !== 18) expr = parseAssignmentExpression(parser, context, privateScope, 0, 0, tokenStart, expr);
				}
			} else if (token === 14) {
				expr = parseSpreadOrRestElement(parser, context, scope, privateScope, 16, kind, 0, 1, 0);
				if (parser.destructible & 16) parser.report(74);
				isNonSimpleParameterList = 1;
				if (isSequence && (parser.getToken() === 16 || parser.getToken() === 18)) expressions.push(expr);
				destructible |= 8;
				break;
			} else {
				destructible |= 16;
				expr = parseExpression(parser, context, privateScope, 1, 1, tokenStart);
				if (isSequence && (parser.getToken() === 16 || parser.getToken() === 18)) expressions.push(expr);
				if (parser.getToken() === 18) {
					if (!isSequence) {
						isSequence = 1;
						expressions = [expr];
					}
				}
				if (isSequence) {
					while (consumeOpt(parser, context | 32, 18)) expressions.push(parseExpression(parser, context, privateScope, 1, 1, parser.tokenStart));
					parser.assignable = 2;
					expr = parser.finishNode({
						type: "SequenceExpression",
						expressions
					}, tokenAfterParenthesesStart);
				}
				consume(parser, context, 16);
				parser.destructible = destructible | previousAwaitYield;
				if (previousFirstAwaitLocation) parser.firstAwaitLocation = previousFirstAwaitLocation;
				if (previousFirstYieldLocation) parser.firstYieldLocation = previousFirstYieldLocation;
				return parser.options.preserveParens ? parser.finishNode({
					type: "ParenthesizedExpression",
					expression: expr
				}, parenthesesStart) : expr;
			}
			if (isSequence && (parser.getToken() === 16 || parser.getToken() === 18)) expressions.push(expr);
			if (!consumeOpt(parser, context | 32, 18)) break;
			if (!isSequence) {
				isSequence = 1;
				expressions = [expr];
			}
			if (parser.getToken() === 16) {
				destructible |= 8;
				break;
			}
		}
		if (isSequence) {
			parser.assignable = 2;
			expr = parser.finishNode({
				type: "SequenceExpression",
				expressions
			}, tokenAfterParenthesesStart);
		}
		consume(parser, context, 16);
		if (destructible & 16 && destructible & 8) parser.report(153);
		destructible |= (parser.destructible & 256 ? 256 : 0) | (parser.destructible & 128 ? 128 : 0);
		if (parser.getToken() === 10) {
			if (destructible & 48) parser.report(49);
			if (context & 2050 && destructible & 128) {
				const loc = parser.firstAwaitLocation;
				if (loc) throw new ParseError(loc.start, loc.end, 31);
				parser.report(31);
			}
			if (context & 1025 && destructible & 256) {
				const loc = parser.firstYieldLocation;
				if (loc) throw new ParseError(loc.start, loc.end, 32);
				parser.report(32);
			}
			if (isNonSimpleParameterList) parser.flags |= 128;
			if (hasStrictReserved) parser.flags |= 256;
			parser.destructible |= previousAwaitYield;
			if (previousFirstAwaitLocation) parser.firstAwaitLocation = previousFirstAwaitLocation;
			if (previousFirstYieldLocation) parser.firstYieldLocation = previousFirstYieldLocation;
			return parseParenthesizedArrow(parser, context, scope, privateScope, isSequence ? expressions : [expr], canAssign, 0, start, origin);
		}
		if (destructible & 64) parser.report(63);
		if (destructible & 8) parser.report(146);
		parser.destructible = (parser.destructible | 256) ^ 256 | destructible | previousAwaitYield;
		if (previousFirstAwaitLocation) parser.firstAwaitLocation = previousFirstAwaitLocation;
		if (previousFirstYieldLocation) parser.firstYieldLocation = previousFirstYieldLocation;
		return parser.options.preserveParens ? parser.finishNode({
			type: "ParenthesizedExpression",
			expression: expr
		}, parenthesesStart) : expr;
	}
	function parseIdentifierOrArrow(parser, context, privateScope, allowRegExp = 0) {
		const { tokenValue, tokenStart, currentLocation } = parser;
		let isNonSimpleParameterList = 0;
		let hasStrictReserved = 0;
		if ((parser.getToken() & 537079808) === 537079808) isNonSimpleParameterList = 1;
		else if ((parser.getToken() & 36864) === 36864) hasStrictReserved = 1;
		const expr = parseIdentifier(parser, context, allowRegExp);
		parser.assignable = 1;
		if (parser.getToken() === 10) {
			const scope = parser.options.lexical ? createArrowHeadParsingScope(parser, context, tokenValue, tokenStart, currentLocation) : void 0;
			if (isNonSimpleParameterList) parser.flags |= 128;
			if (hasStrictReserved) parser.flags |= 256;
			return parseArrowFunctionExpression(parser, context, scope, privateScope, [expr], 0, tokenStart);
		}
		return expr;
	}
	function parseArrowFromIdentifier(parser, context, privateScope, value, expr, inNew, canAssign, isAsync, start, origin = 0) {
		if (!canAssign) parser.report(57);
		if (inNew) parser.report(51);
		parser.flags &= -129;
		return parseArrowFunctionExpression(parser, context, parser.options.lexical ? createArrowHeadParsingScope(parser, context, value, start, parser.currentLocation) : void 0, privateScope, [expr], isAsync, start, origin);
	}
	function parseParenthesizedArrow(parser, context, scope, privateScope, params, canAssign, isAsync, start, origin = 0) {
		if (!canAssign) parser.report(57);
		for (let i = 0; i < params.length; ++i) reinterpretToPattern(parser, params[i]);
		return parseArrowFunctionExpression(parser, context, scope, privateScope, params, isAsync, start, origin);
	}
	function parseArrowFunctionExpression(parser, context, scope, privateScope, params, isAsync, start, origin = 0) {
		if (parser.flags & 1) parser.report(48);
		consume(parser, context | 32, 10);
		const modifierFlags = 535552;
		context = (context | modifierFlags) ^ modifierFlags | (isAsync ? 2048 : 0);
		const expression = parser.getToken() !== 2162700;
		let body;
		scope?.reportScopeError();
		if (expression) {
			parser.flags = (parser.flags | 4928) ^ 4928;
			body = parseExpression(parser, context, privateScope, 1, 0, parser.tokenStart);
		} else {
			scope = scope?.createChildScope(64);
			const modifierFlags = 131084;
			body = parseFunctionBody(parser, (context | modifierFlags) ^ modifierFlags | 4096, scope, privateScope, void 0, void 0, 16);
			switch (parser.getToken()) {
				case 69271571:
					if ((parser.flags & 1) === 0) parser.report(118);
					parser.flags |= 8192;
					break;
				case 67108877:
				case 67174409:
				case 22: parser.report(119);
				case 67174411:
					if ((parser.flags & 1) === 0) parser.report(118);
					parser.flags |= 1024;
			}
			if ((parser.getToken() & 8388608) === 8388608 && (parser.flags & 1) === 0) {
				if (parser.getToken() !== 8673330 || origin !== 32) parser.report(30, KeywordDescTable[parser.getToken() & 255]);
			}
			if ((parser.getToken() & 33619968) === 33619968) parser.report(127);
		}
		parser.assignable = 2;
		return parser.finishNode({
			type: "ArrowFunctionExpression",
			params,
			body,
			async: isAsync === 1,
			expression,
			generator: false
		}, start);
	}
	function parseFormalParametersOrFormalList(parser, context, scope, privateScope, inGroup, kind) {
		consume(parser, context, 67174411);
		parser.flags = (parser.flags | 128) ^ 128;
		parser.strictReservedRange = null;
		parser.firstAwaitLocation = null;
		parser.firstYieldLocation = null;
		const params = [];
		if (consumeOpt(parser, context, 16)) return params;
		context = (context | 131072) ^ 131072;
		let isNonSimpleParameterList = 0;
		while (parser.getToken() !== 18) {
			let left;
			const { tokenStart } = parser;
			const token = parser.getToken();
			if (token & 143360) {
				if ((context & 1) === 0) {
					if ((token & 36864) === 36864) {
						parser.flags |= 256;
						parser.strictReservedRange ??= [tokenStart, parser.currentLocation];
					}
					if ((token & 537079808) === 537079808) parser.flags |= 512;
				}
				left = parseAndClassifyIdentifier(parser, context, scope, kind | 1);
			} else {
				if (token === 2162700) left = parseObjectLiteralOrPattern(parser, context, scope, privateScope, 1, inGroup, 1, kind);
				else if (token === 69271571) left = parseArrayExpressionOrPattern(parser, context, scope, privateScope, 1, inGroup, 1, kind);
				else if (token === 14) left = parseSpreadOrRestElement(parser, context, scope, privateScope, 16, kind, 0, inGroup, 1);
				else parser.report(30, KeywordDescTable[token & 255]);
				isNonSimpleParameterList = 1;
				if (parser.destructible & 48) parser.report(50);
			}
			if (parser.getToken() === 0x4040001b) {
				nextToken(parser, context | 32);
				isNonSimpleParameterList = 1;
				const right = parseExpression(parser, context, privateScope, 1, inGroup, parser.tokenStart);
				left = parser.finishNode({
					type: "AssignmentPattern",
					left,
					right
				}, tokenStart);
			}
			params.push(left);
			if (!consumeOpt(parser, context, 18)) break;
			if (parser.getToken() === 16) break;
		}
		if (isNonSimpleParameterList) parser.flags |= 128;
		if (isNonSimpleParameterList || context & 1) scope?.reportScopeError();
		consume(parser, context, 16);
		return params;
	}
	function parseMemberExpressionNoCall(parser, context, privateScope, expr, inGroup, start) {
		const token = parser.getToken();
		if (token & 67108864) {
			if (token === 67108877) {
				nextToken(parser, context | 262144);
				parser.assignable = 1;
				const property = parsePropertyOrPrivatePropertyName(parser, context, privateScope, 1);
				return parseMemberExpressionNoCall(parser, context, privateScope, parser.finishNode({
					type: "MemberExpression",
					object: expr,
					computed: false,
					property,
					optional: false
				}, start), 0, start);
			} else if (token === 69271571) {
				nextToken(parser, context | 32);
				const { tokenStart } = parser;
				const property = parseExpressions(parser, context, privateScope, inGroup, 1, tokenStart);
				consume(parser, context, 20);
				parser.assignable = 1;
				return parseMemberExpressionNoCall(parser, context, privateScope, parser.finishNode({
					type: "MemberExpression",
					object: expr,
					computed: true,
					property,
					optional: false
				}, start), 0, start);
			} else if (token === 67174408 || token === 67174409) {
				parser.assignable = 2;
				return parseMemberExpressionNoCall(parser, context, privateScope, parser.finishNode({
					type: "TaggedTemplateExpression",
					tag: expr,
					quasi: parser.getToken() === 67174408 ? parseTemplate(parser, context | 64, privateScope) : parseTemplateLiteral(parser, context | 64)
				}, start), 0, start);
			}
		}
		return expr;
	}
	function parseNewExpression(parser, context, privateScope, inGroup) {
		const { tokenStart: start } = parser;
		const id = parseIdentifier(parser, context | 32);
		const { tokenStart } = parser;
		if (consumeOpt(parser, context, 67108877)) {
			if (context & 65536 && parser.getToken() === 209030) {
				parser.assignable = 2;
				return parseMetaProperty(parser, context, id, start);
			}
			parser.report(94);
		}
		parser.assignable = 2;
		if ((parser.getToken() & 16842752) === 16842752) parser.report(65, KeywordDescTable[parser.getToken() & 255]);
		const expr = parsePrimaryExpression(parser, context, privateScope, 2, 1, 0, inGroup, 1, tokenStart);
		context = (context | 131072) ^ 131072;
		if (parser.getToken() === 67108991) parser.report(170);
		const callee = parseMemberExpressionNoCall(parser, context, privateScope, expr, inGroup, tokenStart);
		parser.assignable = 2;
		return parser.finishNode({
			type: "NewExpression",
			callee,
			arguments: parser.getToken() === 67174411 ? parseArguments(parser, context, privateScope, inGroup) : []
		}, start);
	}
	function parseMetaProperty(parser, context, meta, start) {
		const property = parseIdentifier(parser, context);
		return parser.finishNode({
			type: "MetaProperty",
			meta,
			property
		}, start);
	}
	function parseAsyncArrowAfterIdent(parser, context, privateScope, canAssign, start) {
		if ((parser.getToken() & 255) === 110) parser.report(31);
		if (context & 1025 && parser.getToken() === 241771) parser.report(32);
		classifyIdentifier(parser, context, parser.getToken());
		if ((parser.getToken() & 36864) === 36864) parser.flags |= 256;
		return parseArrowFromIdentifier(parser, context & -524289 | 2048, privateScope, parser.tokenValue, parseIdentifier(parser, context), 0, canAssign, 1, start);
	}
	function parseAsyncArrowOrCallExpression(parser, context, privateScope, callee, canAssign, kind, flags, start) {
		nextToken(parser, context | 32);
		const scope = parser.createScopeIfLexical()?.createChildScope(512);
		const previousFirstAwaitLocation = parser.firstAwaitLocation;
		parser.firstAwaitLocation = null;
		const previousFirstYieldLocation = parser.firstYieldLocation;
		parser.firstYieldLocation = null;
		context = (context | 131072) ^ 131072;
		if (consumeOpt(parser, context, 16)) {
			if (parser.getToken() === 10) {
				if (flags & 1) parser.report(48);
				return parseParenthesizedArrow(parser, context, scope, privateScope, [], canAssign, 1, start);
			}
			if (!(context & 1) && parser.options.webcompat) parser.assignable = 4;
			else parser.assignable = 2;
			if (previousFirstAwaitLocation) parser.firstAwaitLocation = previousFirstAwaitLocation;
			if (previousFirstYieldLocation) parser.firstYieldLocation = previousFirstYieldLocation;
			return parser.finishNode({
				type: "CallExpression",
				callee,
				arguments: [],
				optional: false
			}, start);
		}
		let destructible = 0;
		let expr;
		let isNonSimpleParameterList = 0;
		parser.destructible = (parser.destructible | 384) ^ 384;
		const params = [];
		while (parser.getToken() !== 16) {
			const { tokenStart, currentLocation } = parser;
			const token = parser.getToken();
			if (token & 143360) {
				scope?.addBlockName(context, parser.tokenValue, kind, tokenStart, currentLocation);
				if ((token & 537079808) === 537079808) parser.flags |= 512;
				else if ((token & 36864) === 36864) parser.flags |= 256;
				expr = parsePrimaryExpression(parser, context, privateScope, kind, 0, 1, 1, 1, tokenStart);
				if (parser.getToken() === 16 || parser.getToken() === 18) {
					if (parser.assignable & 2) {
						destructible |= 16;
						isNonSimpleParameterList = 1;
					}
				} else {
					if (parser.getToken() === 0x4040001b) isNonSimpleParameterList = 1;
					else destructible |= 16;
					expr = parseMemberOrUpdateExpression(parser, context, privateScope, expr, 1, 0, tokenStart);
					if (parser.getToken() !== 16 && parser.getToken() !== 18) expr = parseAssignmentExpression(parser, context, privateScope, 1, 0, tokenStart, expr);
				}
			} else if (token & 2097152) {
				expr = token === 2162700 ? parseObjectLiteralOrPattern(parser, context, scope, privateScope, 0, 1, 0, kind) : parseArrayExpressionOrPattern(parser, context, scope, privateScope, 0, 1, 0, kind);
				destructible |= parser.destructible;
				isNonSimpleParameterList = 1;
				if (parser.getToken() !== 16 && parser.getToken() !== 18) {
					if (destructible & 8) parser.report(124);
					expr = parseMemberOrUpdateExpression(parser, context, privateScope, expr, 0, 0, tokenStart);
					destructible |= 16;
					if ((parser.getToken() & 8388608) === 8388608) expr = parseBinaryExpression(parser, context, privateScope, 1, start, 4, token, expr);
					if (consumeOpt(parser, context | 32, 22)) expr = parseConditionalExpression(parser, context, privateScope, expr, start);
				}
			} else if (token === 14) {
				expr = parseSpreadOrRestElement(parser, context, scope, privateScope, 16, kind, 1, 1, 0);
				destructible |= (parser.getToken() === 16 ? 0 : 16) | parser.destructible;
				isNonSimpleParameterList = 1;
			} else {
				expr = parseExpression(parser, context, privateScope, 1, 0, tokenStart);
				destructible = 0;
				params.push(expr);
				while (consumeOpt(parser, context | 32, 18)) params.push(parseExpression(parser, context, privateScope, 1, 0, tokenStart));
				destructible |= parser.assignable;
				consume(parser, context, 16);
				parser.destructible = destructible | 16;
				if (!(context & 1) && parser.options.webcompat) parser.assignable = 4;
				else parser.assignable = 2;
				if (previousFirstAwaitLocation) parser.firstAwaitLocation = previousFirstAwaitLocation;
				if (previousFirstYieldLocation) parser.firstYieldLocation = previousFirstYieldLocation;
				return parser.finishNode({
					type: "CallExpression",
					callee,
					arguments: params,
					optional: false
				}, start);
			}
			params.push(expr);
			if (!consumeOpt(parser, context | 32, 18)) break;
		}
		consume(parser, context, 16);
		destructible |= (parser.destructible & 256 ? 256 : 0) | (parser.destructible & 128 ? 128 : 0);
		if (parser.getToken() === 10) {
			if (destructible & 48) parser.report(27);
			if (parser.flags & 1 || flags & 1) parser.report(48);
			if (destructible & 128) {
				const loc = parser.firstAwaitLocation;
				if (loc) throw new ParseError(loc.start, loc.end, 31);
				parser.report(31);
			}
			if (context & 1025 && destructible & 256) {
				const loc = parser.firstYieldLocation;
				if (loc) throw new ParseError(loc.start, loc.end, 32);
				parser.report(32);
			}
			if (isNonSimpleParameterList) parser.flags |= 128;
			return parseParenthesizedArrow(parser, context | 2048, scope, privateScope, params, canAssign, 1, start);
		}
		if (destructible & 64) parser.report(63);
		if (destructible & 8) parser.report(62);
		if (!(context & 1) && parser.options.webcompat) parser.assignable = 4;
		else parser.assignable = 2;
		if (previousFirstAwaitLocation) parser.firstAwaitLocation = previousFirstAwaitLocation;
		if (previousFirstYieldLocation) parser.firstYieldLocation = previousFirstYieldLocation;
		return parser.finishNode({
			type: "CallExpression",
			callee,
			arguments: params,
			optional: false
		}, start);
	}
	function parseRegExpLiteral(parser, context) {
		const { tokenRaw, tokenRegExp, tokenValue, tokenStart } = parser;
		nextToken(parser, context);
		parser.assignable = 2;
		const node = {
			type: "Literal",
			value: tokenValue,
			regex: tokenRegExp
		};
		if (parser.options.raw) node.raw = tokenRaw;
		return parser.finishNode(node, tokenStart);
	}
	function parseClassDeclaration(parser, context, scope, privateScope, flags) {
		let start;
		let decorators;
		if (parser.leadingDecorators.decorators.length) {
			start = parser.leadingDecorators.start;
			decorators = [...parser.leadingDecorators.decorators];
			parser.leadingDecorators.decorators.length = 0;
		} else {
			start = parser.tokenStart;
			decorators = parseDecorators(parser, context, privateScope);
		}
		context = (context | 16385) ^ 16384;
		consume(parser, context, 86094);
		let id = null;
		let superClass = null;
		const { tokenValue, tokenStart, currentLocation } = parser;
		if (parser.getToken() & 4096 && parser.getToken() !== 20565) {
			if (isStrictReservedWord(parser, context, parser.getToken())) parser.report(120);
			if ((parser.getToken() & 537079808) === 537079808) parser.report(121);
			if (scope) {
				scope.addBlockName(context, tokenValue, 32, tokenStart, currentLocation);
				if (flags) {
					if (flags & 2) parser.declareUnboundVariable(tokenValue);
				}
			}
			id = parseIdentifier(parser, context);
		} else if ((flags & 1) === 0) parser.report(39, "Class");
		let inheritedContext = context;
		if (consumeOpt(parser, context | 32, 20565)) {
			superClass = parseLeftHandSideExpression(parser, context, privateScope, 0, 0, 0);
			inheritedContext |= 512;
		} else inheritedContext = (inheritedContext | 512) ^ 512;
		const body = parseClassBody(parser, inheritedContext, context, scope, privateScope, 2, 0, 8);
		return parser.finishNode({
			type: "ClassDeclaration",
			id,
			superClass,
			body,
			...parser.features & 1 ? { decorators } : null
		}, start);
	}
	function parseClassExpression(parser, context, privateScope, inGroup, start) {
		let id = null;
		let superClass = null;
		const decorators = parseDecorators(parser, context, privateScope);
		context = (context | 16385) ^ 16384;
		consume(parser, context, 86094);
		if (parser.getToken() & 4096 && parser.getToken() !== 20565) {
			if (isStrictReservedWord(parser, context, parser.getToken())) parser.report(120);
			if ((parser.getToken() & 537079808) === 537079808) parser.report(121);
			id = parseIdentifier(parser, context);
		}
		let inheritedContext = context;
		if (consumeOpt(parser, context | 32, 20565)) {
			superClass = parseLeftHandSideExpression(parser, context, privateScope, 0, inGroup, 0);
			inheritedContext |= 512;
		} else inheritedContext = (inheritedContext | 512) ^ 512;
		const body = parseClassBody(parser, inheritedContext, context, void 0, privateScope, 2, inGroup);
		parser.assignable = 2;
		return parser.finishNode({
			type: "ClassExpression",
			id,
			superClass,
			body,
			...parser.features & 1 ? { decorators } : null
		}, start);
	}
	function parseDecorators(parser, context, privateScope) {
		const list = [];
		if (parser.features & 1) while (parser.getToken() === 133) list.push(parseDecorator(parser, context, privateScope));
		return list;
	}
	function parseDecorator(parser, context, privateScope) {
		const start = parser.tokenStart;
		nextToken(parser, context | 32);
		const expressionStart = parser.tokenStart;
		let expression;
		if (parser.getToken() === 67174411) expression = parsePrimaryExpression(parser, context, privateScope, 2, 0, 1, 0, 1, start);
		else {
			const token = parser.getToken();
			if ((token & 143360) !== 143360 && !isValidIdentifier(context, token) || context & 1 && (token & 36864) === 36864) parser.report(30, KeywordDescTable[token & 255]);
			if (token === 209006 && context & 2050) parser.report(112);
			if (token === 241771 && context & 1024) parser.report(97, "yield");
			let memberExpression = parseIdentifier(parser, context | 64);
			while (parser.getToken() === 67108877) {
				nextToken(parser, (context | 262152) ^ 8);
				const property = parsePropertyOrPrivatePropertyName(parser, context | 64, privateScope, 1);
				memberExpression = parser.finishNode({
					type: "MemberExpression",
					object: memberExpression,
					computed: false,
					property,
					optional: false
				}, expressionStart);
			}
			expression = memberExpression;
			if (parser.getToken() === 67174411) {
				const args = parseArguments(parser, context, privateScope, 0);
				expression = parser.finishNode({
					type: "CallExpression",
					callee: memberExpression,
					arguments: args,
					optional: false
				}, expressionStart);
			}
		}
		return parser.finishNode({
			type: "Decorator",
			expression
		}, start);
	}
	function parseClassBody(parser, context, inheritedContext, scope, parentScope, kind, inGroup, origin = 0) {
		const { tokenStart } = parser;
		const privateScope = parser.createPrivateScopeIfLexical(parentScope);
		consume(parser, context | 32, 2162700);
		const modifierFlags = 655360;
		context = (context | modifierFlags) ^ modifierFlags;
		const hasConstr = parser.flags & 32;
		parser.flags = (parser.flags | 32) ^ 32;
		const body = [];
		while (parser.getToken() !== 0x4010000f) {
			const decoratorStart = parser.tokenStart;
			const decorators = parseDecorators(parser, context, privateScope);
			if (decorators.length > 0 && parser.tokenValue === "constructor") parser.report(111);
			if (parser.getToken() === 0x4010000f) parser.report(110);
			if (consumeOpt(parser, context, 0x40100011)) {
				if (decorators.length > 0) parser.report(122);
				continue;
			}
			body.push(parseClassElementList(parser, context, scope, privateScope, inheritedContext, kind, decorators, 0, inGroup, decorators.length > 0 ? decoratorStart : parser.tokenStart));
		}
		consume(parser, origin & 8 ? context | 32 : context, 0x4010000f);
		privateScope?.validatePrivateIdentifierRefs();
		parser.flags = parser.flags & -33 | hasConstr;
		return parser.finishNode({
			type: "ClassBody",
			body
		}, tokenStart);
	}
	function parseClassElementList(parser, context, scope, privateScope, inheritedContext, type, decorators, isStatic, inGroup, start) {
		let kind = isStatic ? 32 : 0;
		let key = null;
		const token = parser.getToken();
		if (token & 176128 || token === -0x7fffff87) {
			key = parseIdentifier(parser, context);
			switch (token) {
				case 36970:
					if (!isStatic && parser.getToken() !== 67174411 && (parser.getToken() & 1048576) !== 1048576 && parser.getToken() !== 0x4040001b) return parseClassElementList(parser, context, scope, privateScope, inheritedContext, type, decorators, 1, inGroup, start);
					break;
				case 209005:
					if (parser.getToken() !== 67174411 && (parser.flags & 1) === 0) {
						if ((parser.getToken() & 0x40000000) === 0x40000000) return parsePropertyDefinition(parser, context, privateScope, key, kind, decorators, start);
						kind |= 16 | (optionalBit(parser, context, 8391476) ? 8 : 0);
					}
					break;
				case 209008:
					if (parser.getToken() !== 67174411) {
						if (parser.getToken() === 8391476 && parser.flags & 1) return parsePropertyDefinition(parser, context, privateScope, key, kind, decorators, start);
						if ((parser.getToken() & 0x40000000) === 0x40000000) return parsePropertyDefinition(parser, context, privateScope, key, kind, decorators, start);
						kind |= 256;
					}
					break;
				case 209009:
					if (parser.getToken() !== 67174411) {
						if (parser.getToken() === 8391476 && parser.flags & 1) return parsePropertyDefinition(parser, context, privateScope, key, kind, decorators, start);
						if ((parser.getToken() & 0x40000000) === 0x40000000) return parsePropertyDefinition(parser, context, privateScope, key, kind, decorators, start);
						kind |= 512;
					}
					break;
				case 209010: if (parser.getToken() !== 67174411 && (parser.flags & 1) === 0) {
					if ((parser.getToken() & 0x40000000) === 0x40000000) return parsePropertyDefinition(parser, context, privateScope, key, kind, decorators, start);
					if (parser.features & 1) kind |= 1024;
				}
			}
		} else if (token === 69271571) {
			kind |= 2;
			key = parseComputedPropertyName(parser, inheritedContext, privateScope, inGroup);
		} else if ((token & 0x8000000) === 0x8000000) key = parseLiteral(parser, context);
		else if (token === 8391476) {
			kind |= 8;
			nextToken(parser, context);
		} else if (parser.getToken() === 131) {
			kind |= 8192;
			key = parsePrivateIdentifier(parser, context | 16, privateScope, 768);
		} else if ((parser.getToken() & 0x40000000) === 0x40000000) kind |= 128;
		else if (isStatic && token === 2162700) return parseStaticBlock(parser, context | 16, scope, privateScope, start);
		else if (token === -0x7fffff86) {
			key = parseIdentifier(parser, context);
			if (parser.getToken() !== 67174411) parser.report(30, KeywordDescTable[parser.getToken() & 255]);
		} else parser.report(30, KeywordDescTable[parser.getToken() & 255]);
		if (kind & 1816) {
			if (parser.getToken() & 143360 || parser.getToken() === -0x7fffff87 || parser.getToken() === -0x7fffff86) key = parseIdentifier(parser, context);
			else if ((parser.getToken() & 0x8000000) === 0x8000000) key = parseLiteral(parser, context);
			else if (parser.getToken() === 69271571) {
				kind |= 2;
				key = parseComputedPropertyName(parser, context, privateScope, 0);
			} else if (parser.getToken() === 131) {
				kind |= 8192;
				key = parsePrivateIdentifier(parser, context, privateScope, kind);
			} else parser.report(137);
		}
		if ((kind & 2) === 0) {
			if (parser.tokenValue === "constructor") {
				if ((parser.getToken() & 0x40000000) === 0x40000000) parser.report(131);
				else if ((kind & 32) === 0 && parser.getToken() === 67174411) {
					if (kind & 920) parser.report(53, "accessor");
					else if ((context & 512) === 0) {
						if (parser.flags & 32) parser.report(54);
						else parser.flags |= 32;
					}
				}
				kind |= 64;
			} else if ((kind & 8192) === 0 && kind & 32 && parser.tokenValue === "prototype") parser.report(52);
		}
		if (kind & 1024 || parser.getToken() !== 67174411 && (kind & 768) === 0) return parsePropertyDefinition(parser, context, privateScope, key, kind, decorators, start);
		const value = parseMethodDefinition(parser, context | 16, privateScope, kind, inGroup, parser.tokenStart);
		return parser.finishNode({
			type: "MethodDefinition",
			kind: (kind & 32) === 0 && kind & 64 ? "constructor" : kind & 256 ? "get" : kind & 512 ? "set" : "method",
			static: (kind & 32) > 0,
			computed: (kind & 2) > 0,
			key,
			value,
			...parser.features & 1 ? { decorators } : null
		}, start);
	}
	function parsePrivateIdentifier(parser, context, privateScope, kind) {
		const { tokenStart } = parser;
		nextToken(parser, context);
		const { tokenValue } = parser;
		if (tokenValue === "constructor") parser.report(130);
		if (parser.options.lexical) {
			if (!privateScope) parser.report(4, tokenValue);
			if (kind) privateScope.addPrivateIdentifier(tokenValue, kind);
			else privateScope.addPrivateIdentifierRef(tokenValue);
		}
		nextToken(parser, context);
		return parser.finishNode({
			type: "PrivateIdentifier",
			name: tokenValue
		}, tokenStart);
	}
	function parsePropertyDefinition(parser, context, privateScope, key, state, decorators, start) {
		let value = null;
		if (state & 8) parser.report(0);
		if (parser.getToken() === 0x4040001b) {
			nextToken(parser, context | 32);
			const { tokenStart } = parser;
			if (parser.getToken() === 537079928) parser.report(121);
			const modifierFlags = 11272 | ((state & 64) === 0 ? 16896 : 0);
			context = (context | modifierFlags) ^ modifierFlags | (state & 8 ? 1024 : 0) | (state & 16 ? 2048 : 0) | (state & 64 ? 16384 : 0) | 65792;
			value = parsePrimaryExpression(parser, context | 16, privateScope, 2, 0, 1, 0, 1, tokenStart, 0, 1);
			if ((parser.getToken() & 0x40000000) !== 0x40000000 || (parser.getToken() & 4194304) === 4194304) {
				value = parseMemberOrUpdateExpression(parser, context | 16, privateScope, value, 0, 0, tokenStart);
				value = parseAssignmentExpression(parser, context | 16, privateScope, 0, 0, tokenStart, value);
			}
		}
		matchOrInsertSemicolon(parser, context);
		return parser.finishNode({
			type: state & 1024 ? "AccessorProperty" : "PropertyDefinition",
			key,
			value,
			static: (state & 32) > 0,
			computed: (state & 2) > 0,
			...parser.features & 1 ? { decorators } : null
		}, start);
	}
	function parseBindingPattern(parser, context, scope, privateScope, kind, origin = 0) {
		if (parser.getToken() & 143360 || (context & 1) === 0 && parser.getToken() === -0x7fffff86) return parseAndClassifyIdentifier(parser, context, scope, kind, origin);
		if ((parser.getToken() & 2097152) !== 2097152) parser.report(30, KeywordDescTable[parser.getToken() & 255]);
		const left = parser.getToken() === 69271571 ? parseArrayExpressionOrPattern(parser, context, scope, privateScope, 1, 0, 1, kind, origin) : parseObjectLiteralOrPattern(parser, context, scope, privateScope, 1, 0, 1, kind, origin);
		if (parser.destructible & 16) parser.report(50);
		if (parser.destructible & 32) parser.report(50);
		return left;
	}
	function parseAndClassifyIdentifier(parser, context, scope, kind, origin = 0) {
		const token = parser.getToken();
		if (context & 1) {
			if ((token & 537079808) === 537079808) parser.report(121);
			else if ((token & 36864) === 36864 || token === -0x7fffff86) parser.report(120);
		}
		if ((token & 20480) === 20480) parser.report(102);
		if (token === 241771) {
			if (context & 1024) parser.report(32);
			if (context & 2) parser.report(113);
		}
		if ((token & 255) === 73) {
			if (kind & 24) parser.report(100);
		}
		if (token === 209006) {
			if (context & 2048) parser.report(178);
			if (context & 2) parser.report(112);
		}
		const { tokenValue, tokenStart, currentLocation } = parser;
		nextToken(parser, context);
		scope?.addVarOrBlock(context, tokenValue, kind, tokenStart, currentLocation, origin);
		return parser.finishNode({
			type: "Identifier",
			name: tokenValue
		}, tokenStart);
	}
	function parseJSXRootElementOrFragment(parser, context, privateScope, inJSXChild, start) {
		if (!inJSXChild) consume(parser, context, 8456256);
		if (parser.getToken() === 8390721) {
			const openingFragment = parseJSXOpeningFragment(parser, start);
			const [children, closingFragment] = parseJSXChildrenAndClosingFragment(parser, context, privateScope, inJSXChild);
			return parser.finishNode({
				type: "JSXFragment",
				openingFragment,
				children,
				closingFragment
			}, start);
		}
		if (parser.getToken() === 8457014) parser.report(30, KeywordDescTable[parser.getToken() & 255]);
		let closingElement = null;
		let children = [];
		const openingElement = parseJSXOpeningElementOrSelfCloseElement(parser, context, privateScope, inJSXChild, start);
		if (!openingElement.selfClosing) {
			[children, closingElement] = parseJSXChildrenAndClosingElement(parser, context, privateScope, inJSXChild);
			const close = isEqualTagName(closingElement.name);
			if (isEqualTagName(openingElement.name) !== close) parser.report(157, close);
		}
		return parser.finishNode({
			type: "JSXElement",
			children,
			openingElement,
			closingElement
		}, start);
	}
	function parseJSXOpeningFragment(parser, start) {
		nextJSXToken(parser);
		return parser.finishNode({ type: "JSXOpeningFragment" }, start);
	}
	function parseJSXClosingElement(parser, context, inJSXChild, start) {
		consume(parser, context, 8457014);
		const name = parseJSXElementName(parser, context);
		if (parser.getToken() !== 8390721) parser.report(25, KeywordDescTable[65]);
		if (inJSXChild) nextJSXToken(parser);
		else nextToken(parser, context);
		return parser.finishNode({
			type: "JSXClosingElement",
			name
		}, start);
	}
	function parseJSXClosingFragment(parser, context, inJSXChild, start) {
		consume(parser, context, 8457014);
		if (parser.getToken() !== 8390721) parser.report(25, KeywordDescTable[65]);
		if (inJSXChild) nextJSXToken(parser);
		else nextToken(parser, context);
		return parser.finishNode({ type: "JSXClosingFragment" }, start);
	}
	function parseJSXChildrenAndClosingElement(parser, context, privateScope, inJSXChild) {
		const children = [];
		while (true) {
			const child = parseJSXChildOrClosingElement(parser, context, privateScope, inJSXChild);
			if (child.type === "JSXClosingElement") return [children, child];
			children.push(child);
		}
	}
	function parseJSXChildrenAndClosingFragment(parser, context, privateScope, inJSXChild) {
		const children = [];
		while (true) {
			const child = parseJSXChildOrClosingFragment(parser, context, privateScope, inJSXChild);
			if (child.type === "JSXClosingFragment") return [children, child];
			children.push(child);
		}
	}
	function parseJSXChildOrClosingElement(parser, context, privateScope, inJSXChild) {
		if (parser.getToken() === 138) return parseJSXText(parser);
		if (parser.getToken() === 2162700) return parseJSXExpressionContainer(parser, context, privateScope, 1, 0);
		if (parser.getToken() === 8456256) {
			const { tokenStart } = parser;
			nextToken(parser, context);
			if (parser.getToken() === 8457014) return parseJSXClosingElement(parser, context, inJSXChild, tokenStart);
			return parseJSXRootElementOrFragment(parser, context, privateScope, 1, tokenStart);
		}
		parser.report(0);
	}
	function parseJSXChildOrClosingFragment(parser, context, privateScope, inJSXChild) {
		if (parser.getToken() === 138) return parseJSXText(parser);
		if (parser.getToken() === 2162700) return parseJSXExpressionContainer(parser, context, privateScope, 1, 0);
		if (parser.getToken() === 8456256) {
			const { tokenStart } = parser;
			nextToken(parser, context);
			if (parser.getToken() === 8457014) return parseJSXClosingFragment(parser, context, inJSXChild, tokenStart);
			return parseJSXRootElementOrFragment(parser, context, privateScope, 1, tokenStart);
		}
		parser.report(0);
	}
	function parseJSXText(parser) {
		const start = parser.tokenStart;
		nextJSXToken(parser);
		const node = {
			type: "JSXText",
			value: parser.tokenValue
		};
		if (parser.options.raw) node.raw = parser.tokenRaw;
		return parser.finishNode(node, start);
	}
	function parseJSXOpeningElementOrSelfCloseElement(parser, context, privateScope, inJSXChild, start) {
		if ((parser.getToken() & 143360) !== 143360 && (parser.getToken() & 4096) !== 4096) parser.report(0);
		const tagName = parseJSXElementName(parser, context);
		const attributes = parseJSXAttributes(parser, context, privateScope);
		const selfClosing = parser.getToken() === 8457014;
		if (selfClosing) consume(parser, context | 1048576, 8457014);
		if (parser.getToken() !== 8390721) parser.report(25, KeywordDescTable[65]);
		if (inJSXChild || !selfClosing) nextJSXToken(parser);
		else nextToken(parser, context);
		return parser.finishNode({
			type: "JSXOpeningElement",
			name: tagName,
			attributes,
			selfClosing
		}, start);
	}
	function parseJSXElementName(parser, context) {
		const { tokenStart } = parser;
		rescanJSXIdentifier(parser);
		let key = parseJSXIdentifier(parser, context);
		if (parser.getToken() === 21) return parseJSXNamespacedName(parser, context, key, tokenStart);
		while (consumeOpt(parser, context, 67108877)) {
			rescanJSXIdentifier(parser);
			key = parseJSXMemberExpression(parser, context, key, tokenStart);
		}
		return key;
	}
	function parseJSXMemberExpression(parser, context, object, start) {
		const property = parseJSXIdentifier(parser, context);
		return parser.finishNode({
			type: "JSXMemberExpression",
			object,
			property
		}, start);
	}
	function parseJSXAttributes(parser, context, privateScope) {
		const attributes = [];
		while (parser.getToken() !== 8457014 && parser.getToken() !== 8390721 && parser.getToken() !== 1048576) attributes.push(parseJsxAttribute(parser, context, privateScope));
		return attributes;
	}
	function parseJSXSpreadAttribute(parser, context, privateScope) {
		const start = parser.tokenStart;
		nextToken(parser, context);
		consume(parser, context, 14);
		const expression = parseExpression(parser, context, privateScope, 1, 0, parser.tokenStart);
		consume(parser, context, 0x4010000f);
		return parser.finishNode({
			type: "JSXSpreadAttribute",
			argument: expression
		}, start);
	}
	function parseJsxAttribute(parser, context, privateScope) {
		const { tokenStart } = parser;
		if (parser.getToken() === 2162700) return parseJSXSpreadAttribute(parser, context, privateScope);
		rescanJSXIdentifier(parser);
		let value = null;
		let name = parseJSXIdentifier(parser, context);
		if (parser.getToken() === 21) name = parseJSXNamespacedName(parser, context, name, tokenStart);
		if (parser.getToken() === 0x4040001b) switch (scanJSXAttributeValue(parser, context)) {
			case 0x8010003:
				value = parseLiteral(parser, context);
				break;
			case 8456256:
				value = parseJSXRootElementOrFragment(parser, context, privateScope, 0, parser.tokenStart);
				break;
			case 2162700:
				value = parseJSXExpressionContainer(parser, context, privateScope, 0, 1);
				break;
			default: parser.report(156);
		}
		return parser.finishNode({
			type: "JSXAttribute",
			value,
			name
		}, tokenStart);
	}
	function parseJSXNamespacedName(parser, context, namespace, start) {
		consume(parser, context, 21);
		const name = parseJSXIdentifier(parser, context);
		return parser.finishNode({
			type: "JSXNamespacedName",
			namespace,
			name
		}, start);
	}
	function parseJSXExpressionContainer(parser, context, privateScope, inJSXChild, isAttr) {
		const { tokenStart: start } = parser;
		nextToken(parser, context | 32);
		const { tokenStart } = parser;
		if (parser.getToken() === 14) return parseJSXSpreadChild(parser, context, privateScope, start);
		let expression;
		if (parser.getToken() === 0x4010000f) {
			if (isAttr) parser.report(159);
			expression = parseJSXEmptyExpression(parser, {
				index: parser.startIndex,
				line: parser.startLine,
				column: parser.startColumn
			});
		} else expression = parseExpression(parser, context, privateScope, 1, 0, tokenStart);
		if (parser.getToken() !== 0x4010000f) parser.report(25, KeywordDescTable[15]);
		if (inJSXChild) nextJSXToken(parser);
		else nextToken(parser, context);
		return parser.finishNode({
			type: "JSXExpressionContainer",
			expression
		}, start);
	}
	function parseJSXSpreadChild(parser, context, privateScope, start) {
		consume(parser, context, 14);
		const expression = parseExpression(parser, context, privateScope, 1, 0, parser.tokenStart);
		consume(parser, context, 0x4010000f);
		return parser.finishNode({
			type: "JSXSpreadChild",
			expression
		}, start);
	}
	function parseJSXEmptyExpression(parser, start) {
		return parser.finishNode({ type: "JSXEmptyExpression" }, start, parser.tokenStart);
	}
	function parseJSXIdentifier(parser, context) {
		const start = parser.tokenStart;
		if (!(parser.getToken() & 143360)) parser.report(30, KeywordDescTable[parser.getToken() & 255]);
		const { tokenValue } = parser;
		nextToken(parser, context | 1048576);
		return parser.finishNode({
			type: "JSXIdentifier",
			name: tokenValue
		}, start);
	}
	var { version } = packageJson;
	function parseScript(source, options) {
		return parseSource(source, {
			...options,
			sourceType: "script"
		});
	}
	// src/tauri/youtube-worker/n-factory.ts
	function walkTree(node, visit) {
		if (!node || typeof node !== "object") return;
		const record = node;
		if (typeof record.type !== "string") return;
		visit(node);
		for (const child of Object.values(record)) if (Array.isArray(child)) for (const item of child) walkTree(item, visit);
		else walkTree(child, visit);
	}
	function literalString(node) {
		return node?.type === "Literal" && typeof node.value === "string" ? node.value : null;
	}
	function literalNumber(node) {
		return node?.type === "Literal" && typeof node.value === "number" ? node.value : null;
	}
	/** Reads `var t = "a}b}c".split("}")` style declarations. */
	function findStringTable(body) {
		for (const statement of body) {
			if (statement.type !== "VariableDeclaration") continue;
			const declaration = statement.declarations[0];
			if (declaration?.id.type !== "Identifier") continue;
			const init = declaration.init;
			if (init?.type !== "CallExpression") continue;
			const callee = init.callee;
			if (callee.type !== "MemberExpression") continue;
			const source = literalString(callee.object);
			const separator = literalString(init.arguments[0]);
			if (source === null || separator === null) continue;
			return {
				name: declaration.id.name,
				values: source.split(separator)
			};
		}
		return null;
	}
	/** Collects named functions whose parameters are all plain identifiers. */
	function collectNamedFunctions(body) {
		const found = /* @__PURE__ */ new Map();
		const consider = (name, node) => {
			if (!name) return;
			if (node.params.length < 2) return;
			if (node.params.every((param) => param.type === "Identifier")) found.set(name, node);
		};
		for (const statement of body) if (statement.type === "FunctionDeclaration") consider(statement.id?.name, statement);
		else if (statement.type === "VariableDeclaration") {
			for (const declaration of statement.declarations) if (declaration.id.type === "Identifier" && declaration.init?.type === "FunctionExpression") consider(declaration.id.name, declaration.init);
		} else if (statement.type === "ExpressionStatement" && statement.expression.type === "AssignmentExpression" && statement.expression.left.type === "Identifier" && statement.expression.right.type === "FunctionExpression") consider(statement.expression.left.name, statement.expression.right);
		return found;
	}
	/** Reads the `var h = a ^ b` head plus every `table[h ^ offset]` lookup. */
	function readDispatcher(node, tableName) {
		const head = node.body?.body[0];
		if (head?.type !== "VariableDeclaration") return null;
		const declaration = head.declarations[0];
		if (declaration?.id.type !== "Identifier") return null;
		const init = declaration.init;
		if (init?.type !== "BinaryExpression" || init.operator !== "^") return null;
		if (init.left.type !== "Identifier" || init.right.type !== "Identifier") return null;
		const paramNames = node.params.map((param) => param.type === "Identifier" ? param.name : "");
		const firstPosition = paramNames.indexOf(init.left.name);
		const secondPosition = paramNames.indexOf(init.right.name);
		if (firstPosition < 0 || secondPosition < 0) return null;
		const keyName = declaration.id.name;
		const offsets = /* @__PURE__ */ new Set();
		walkTree(node.body, (child) => {
			if (child.type !== "MemberExpression" || !child.computed) return;
			if (child.object.type !== "Identifier" || child.object.name !== tableName) return;
			const index = child.property;
			if (index.type !== "BinaryExpression" || index.operator !== "^") return;
			if (index.left.type !== "Identifier" || index.left.name !== keyName) return;
			const offset = literalNumber(index.right);
			if (offset !== null) offsets.add(offset);
		});
		return {
			keyPositions: [firstPosition, secondPosition],
			offsets: [...offsets]
		};
	}
	function numericArgs(args, count) {
		const literalArgs = args.slice(0, count);
		const numbers = [];
		for (const arg of literalArgs) {
			const value = literalNumber(arg);
			if (value === null) return null;
			numbers.push(value);
		}
		return numbers;
	}
	function findUrlFactory(body) {
		const table = findStringTable(body);
		if (!table) return null;
		const dispatchers = /* @__PURE__ */ new Map();
		for (const [name, node] of collectNamedFunctions(body)) {
			const dispatcher = readDispatcher(node, table.name);
			if (dispatcher) dispatchers.set(name, dispatcher);
		}
		if (dispatchers.size === 0) return null;
		let answer = null;
		walkTree({
			type: "Program",
			body
		}, (node) => {
			if (answer || node.type !== "CallExpression") return;
			if (node.callee.type !== "Identifier") return;
			const dispatcher = dispatchers.get(node.callee.name);
			if (!dispatcher) return;
			const [firstPos, secondPos] = dispatcher.keyPositions;
			const firstKey = literalNumber(node.arguments[firstPos]);
			const secondKey = literalNumber(node.arguments[secondPos]);
			if (firstKey === null || secondKey === null) return;
			const combined = firstKey ^ secondKey;
			const resolved = dispatcher.offsets.map((offset) => table.values[combined ^ offset]);
			if (!resolved.includes("alr") || !resolved.includes("yes")) return;
			const needed = Math.max(firstPos, secondPos) + 1;
			const args = numericArgs(node.arguments, needed);
			if (!args) return;
			answer = {
				name: node.callee.name,
				args
			};
		});
		return answer;
	}
	// src/tauri/youtube-worker/n-solver.ts
	/**
	* Solves YouTube's `n` parameter using the TV player itself.
	*
	* The player script is downloaded once per player id, its wrapper body is
	* located, and the URL factory is exposed on `globalThis` by splicing an
	* assignment into the script right before evaluation. Each value is then
	* pushed through a URL object built by that factory: set `n`, invoke the
	* transform method the URL object carries, read `n` back.
	*/
	var PLAYER_PATHS = ["tv-player-ias-tcl.vflset/tv-player-ias-tcl.js", "tv-player-ias.vflset/tv-player-ias.js"];
	var SKIPPED_MEMBERS = /* @__PURE__ */ new Set([
		"constructor",
		"set",
		"get",
		"clone"
	]);
	var PROBE_URL = "https://youtube.com/watch?v=air";
	var SOLVED_SHAPE = /^[\w-]+$/;
	var inFlight = /* @__PURE__ */ new Map();
	async function downloadPlayer(playerId) {
		for (const playerPath of PLAYER_PATHS) {
			const response = await fetch("/s/player/" + playerId + "/" + playerPath);
			if (response.ok) return response.text();
		}
		throw new Error("YouTube TV player " + playerId + " is unavailable");
	}
	/** The player wraps everything in one big function call; return its body. */
	function wrapperBody(program) {
		for (const statement of program.body) {
			if (statement.type !== "ExpressionStatement") continue;
			const call = statement.expression;
			if (call.type !== "CallExpression") continue;
			const head = call.callee.type === "MemberExpression" ? call.callee.object : call.callee;
			if (head.type === "FunctionExpression" && head.body) return head.body;
		}
		throw new Error("YouTube TV player has an unexpected layout");
	}
	function exposeFactory(source, body, playerId) {
		const factory = findUrlFactory(body.body);
		if (!factory) throw new Error("YouTube TV player url factory not found");
		const slot = "__airUrlFactory_" + playerId.replace(/\W/g, "_");
		const insertAt = (body.range?.[1] ?? source.length) - 1;
		const instrumented = source.slice(0, insertAt) + ";globalThis." + slot + "=" + factory.name + ";" + source.slice(insertAt);
		new Function(instrumented).call(globalThis);
		const builder = Reflect.get(globalThis, slot);
		if (typeof builder !== "function") throw new Error("YouTube TV player url factory is not callable");
		return builder;
	}
	async function loadPlayer(playerId) {
		const source = await downloadPlayer(playerId);
		const stamp = /signatureTimestamp:(\d+)/.exec(source)?.[1];
		const signatureTimestamp = stamp === void 0 ? NaN : Number(stamp);
		if (!Number.isFinite(signatureTimestamp)) throw new Error("YouTube TV player has no signature timestamp");
		const body = wrapperBody(parseScript(source, { ranges: true }));
		const factory = findUrlFactory(body.body);
		if (!factory) throw new Error("YouTube TV player url factory not found");
		return {
			signatureTimestamp,
			factory,
			build: exposeFactory(source, body, playerId)
		};
	}
	function findTransform(url) {
		const prototype = Object.getPrototypeOf(url);
		const name = [...Object.keys(prototype), ...Object.getOwnPropertyNames(prototype)].find((candidate) => !SKIPPED_MEMBERS.has(candidate) && typeof Reflect.get(url, candidate) === "function");
		const transform = name ? Reflect.get(url, name) : void 0;
		if (typeof transform !== "function") throw new Error("YouTube TV player url has no transform");
		return transform;
	}
	function transformValue(player, value) {
		const url = player.build(...player.factory.args, PROBE_URL);
		url.set("n", value);
		Reflect.apply(findTransform(url), url, []);
		const result = String(url.get("n") ?? "");
		if (!result || result === value || !SOLVED_SHAPE.test(result)) throw new Error("YouTube TV player returned an invalid n value");
		return result;
	}
	async function solveN(playerId, values) {
		let loading = inFlight.get(playerId);
		if (!loading) {
			loading = loadPlayer(playerId);
			inFlight.set(playerId, loading);
			loading.catch(() => inFlight.delete(playerId));
		}
		const player = await loading;
		return {
			signatureTimestamp: player.signatureTimestamp,
			values: values.map((value) => transformValue(player, value))
		};
	}
	// src/tauri/youtube-worker/player-eval.ts
	var CACHE_LIMIT = 4;
	var cache = /* @__PURE__ */ new Map();
	function compileSnippet(script) {
		const hit = cache.get(script);
		if (hit) return hit;
		const factory = new Function("airN", "airSp", "airSig", script + "\nreturn process(airN, airSp, airSig);");
		cache.set(script, factory);
		while (cache.size > CACHE_LIMIT) {
			const oldest = cache.keys().next().value;
			if (oldest === void 0) break;
			cache.delete(oldest);
		}
		return factory;
	}
	/** Only plain string fields travel back over IPC. */
	function evalPlayerScript(script, env) {
		const produced = compileSnippet(script)(env.n, env.sp, env.sig);
		const fields = {};
		if (produced && typeof produced === "object") {
			for (const [key, value] of Object.entries(produced)) if (typeof value === "string") fields[key] = value;
		}
		return fields;
	}
	// src/tauri/youtube-worker/main.ts
	var textOf = (value) => String(value ?? "");
	function handle(method, payload) {
		switch (method) {
			case "mint": return mintWebPoToken(textOf(payload.identifier));
			case "tv-session": return getTvSession();
			case "solve-n": {
				const values = Array.isArray(payload.values) ? payload.values.map(textOf) : [];
				return solveN(textOf(payload.playerId), values);
			}
			case "player-eval": {
				const env = payload.env ?? {};
				return Promise.resolve().then(() => evalPlayerScript(textOf(payload.script), {
					n: textOf(env.n),
					sp: textOf(env.sp),
					sig: textOf(env.sig)
				}));
			}
			default: return Promise.reject(/* @__PURE__ */ new Error("unknown worker method"));
		}
	}
	var seen = /* @__PURE__ */ new Set();
	var seenOrder = [];
	var running = /* @__PURE__ */ new Set();
	function startRequest(request) {
		if (!request || typeof request.id !== "number" || !Number.isFinite(request.id)) return;
		if (seen.has(request.id)) return;
		seen.add(request.id);
		seenOrder.push(request.id);
		while (seenOrder.length > 512) {
			const oldest = seenOrder.shift();
			if (oldest !== void 0) seen.delete(oldest);
		}
		const payload = request.payload ?? {};
		const task = Promise.resolve().then(() => handle(request.method, payload)).then((value) => sendWorkerReply({
			id: request.id,
			value
		}), (error) => {
			const message = error instanceof Error ? error.message : String(error);
			return sendWorkerReply({
				id: request.id,
				error: message || "YouTube worker failed"
			});
		}).catch(() => {}).finally(() => {
			running.delete(task);
		});
		running.add(task);
	}
	globalThis.__AIR_WORKER_DELIVER__ = startRequest;
	/**
	* The TV session fetches YouTube pages with an "x-air-user-agent" header asking for the
	* Cobalt (TV) user agent. A page cannot set User-Agent itself, so those requests are sent
	* through the backend, which swaps the header into the real User-Agent like the old
	* Electron main process did. Every other fetch is left untouched.
	*/
	function installTvFetch() {
		const original = globalThis.fetch.bind(globalThis);
		const patched = async (input, init) => {
			let agent = "";
			const headers = [];
			new Headers(init?.headers).forEach((value, key) => {
				if (key.toLowerCase() === "x-air-user-agent") agent = value;
				else headers.push([key, value]);
			});
			if (!agent) return original(input, init);
			headers.push(["x-air-user-agent", agent]);
			const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
			const reply = await callBackend("potoken:http", {
				url: new URL(raw, location.href).toString(),
				method: init?.method ?? "GET",
				headers,
				body: typeof init?.body === "string" ? init.body : null
			});
			return new Response(reply.body, { status: reply.status });
		};
		globalThis.fetch = patched;
	}
	/** Sends a diagnostic line to the backend, which logs it to stderr when debugging. */
	function logWorker(message) {
		callBackend("potoken:log", message).catch(() => {});
	}
	async function announceReady() {
		let lastError = "";
		for (let attempt = 0; attempt < 40; attempt += 1) try {
			await callBackend("potoken:ready", { gen: WORKER_GENERATION });
			return;
		} catch (error) {
			lastError = error instanceof Error ? error.message : String(error);
			await sleep(250);
		}
		logWorker("worker did not become ready: " + lastError);
	}
	async function boot() {
		installTvFetch();
		const signal = () => {
			announceReady();
		};
		if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", signal, { once: true });
		else signal();
	}
	boot();
})();
