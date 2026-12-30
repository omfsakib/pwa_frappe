// Registers this browser for Firebase Cloud Messaging (FCM) and gives its token to the server.
// No Desk here: used by the desk (fcm.js) and by app pages outside it (pwa_push.bundle.js).
//
// iOS / Safari:
// - iOS (16.4+) offers push only to a site added to the Home Screen and opened from there.
// - Safari asks for notification permission only after a tap: the page passes `askWithButton`.

/* global firebase */

import { isIos, isStandalone } from "./pwa_head.js";

const FIREBASE_SDK_VERSION = "10.8.0";
const SNOOZE_STORAGE_KEY = "pwa_frappe_push_prompt_snoozed_until";
const SNOOZE_DAYS = 14;

function storageGet(key) {
	try {
		return localStorage.getItem(key);
	} catch (e) {
		return null;
	}
}

function storageSet(key, value) {
	try {
		localStorage.setItem(key, value);
	} catch (e) {
		// private mode: nothing to remember
	}
}

export function isSnoozed() {
	return Number(storageGet(SNOOZE_STORAGE_KEY) || 0) > Date.now();
}

export function snooze() {
	storageSet(SNOOZE_STORAGE_KEY, String(Date.now() + SNOOZE_DAYS * 24 * 3600 * 1000));
}

function isSafari() {
	const ua = navigator.userAgent;
	return /Safari/.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|Android/.test(ua);
}

function needsUserGesture() {
	return isIos() || isSafari();
}

function loadScript(src) {
	return new Promise(function (resolve, reject) {
		if (document.querySelector('script[src="' + src + '"]')) {
			resolve();
			return;
		}
		const script = document.createElement("script");
		script.src = src;
		script.onload = resolve;
		script.onerror = reject;
		document.head.appendChild(script);
	});
}

function loadFirebaseCompatSdk() {
	const base = "https://www.gstatic.com/firebasejs/" + FIREBASE_SDK_VERSION + "/";
	return loadScript(base + "firebase-app-compat.js").then(function () {
		return loadScript(base + "firebase-messaging-compat.js");
	});
}

// The worker just registered is not active yet on the first visit, and a subscription needs an active
// one. Not navigator.serviceWorker.ready: an app page may be controlled by the app's own worker.
function whenActive(registration) {
	if (registration.active) {
		return Promise.resolve(registration);
	}
	const worker = registration.installing || registration.waiting;
	return new Promise(function (resolve, reject) {
		if (!worker) {
			reject(new Error("No service worker to wait for"));
			return;
		}
		worker.addEventListener("statechange", function () {
			if (worker.state === "activated") {
				resolve(registration);
			} else if (worker.state === "redundant") {
				reject(new Error("The service worker could not be installed"));
			}
		});
	});
}

function registerToken(config, registration, call) {
	if (!firebase.apps.length) {
		firebase.initializeApp(config.config);
	}
	return firebase
		.messaging()
		.getToken({
			vapidKey: config.vapid_public_key,
			serviceWorkerRegistration: registration,
		})
		.then(function (token) {
			// On every page load: the token is the browser's, whoever is logged in, and only the
			// server knows whose device it is now.
			return token && call("subscribe", { fcm_token: token });
		});
}

// call(method, args): a pwa_frappe.fcm method; askWithButton(onTap): show a button, run onTap from it;
// alwaysAskWithButton: also where the browser would allow asking on page load; onIosBrowser: iOS, not installed.
export function setupPush({ call, askWithButton, alwaysAskWithButton, onIosBrowser }) {
	if (!("serviceWorker" in navigator)) {
		return Promise.resolve();
	}
	return call("get_fcm_config")
		.then(function (config) {
			if (!config || !config.config || !config.vapid_public_key) {
				return;
			}
			// Push on iOS works only in the app added to the Home Screen.
			if (isIos() && !isStandalone()) {
				return onIosBrowser && onIosBrowser();
			}
			if (!("Notification" in window) || !("PushManager" in window)) {
				return;
			}
			if (Notification.permission === "denied") {
				return;
			}

			const register = function () {
				return loadFirebaseCompatSdk()
					.then(function () {
						return firebase.messaging.isSupported();
					})
					.then(function (supported) {
						if (!supported) {
							console.log("[FCM] Push messaging is not supported in this browser");
							return;
						}
						return navigator.serviceWorker
							.register("/sw.js")
							.then(whenActive)
							.then(function (registration) {
								return registerToken(config, registration, call);
							});
					})
					.catch(function (err) {
						console.log("[FCM] Could not register for push:", err?.message || err);
					});
			};
			const ask = function () {
				return Notification.requestPermission().then(function (permission) {
					if (permission === "granted") {
						return register();
					}
				});
			};

			if (Notification.permission === "granted") {
				return register();
			}
			if (alwaysAskWithButton || needsUserGesture()) {
				// Safari requires the question to come directly from the tap.
				return isSnoozed() ? undefined : askWithButton(ask);
			}
			return ask();
		})
		.catch(function (err) {
			console.log("[FCM] Push notifications not initialized:", err?.message || err);
		});
}
