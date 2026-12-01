// Copyright (c) 2026, Md Omar Faruk and contributors
// For license information, please see license.txt
//
// Registers the browser for Firebase Cloud Messaging (FCM) push notifications
// and subscribes the current desk user's token, so `Notification Log` entries
// created by `pwa_frappe.fcm.send_push_notification` can reach them even when
// the desk tab is closed. The service worker (www/sw.js) shows every push, also while the
// desk is open, so the page does not show its own copy.
//
// iOS / Safari:
// - iOS (16.4+) offers push only to a site added to the Home Screen and opened from there.
// - Safari asks for notification permission only after a tap, so instead of asking on page
//   load we show a one-time "Enable notifications" dialog and ask from its button.

/* global firebase */

import { isIos, isStandalone } from "./pwa_head.js";

const FIREBASE_SDK_VERSION = "10.8.0";
const TOKEN_STORAGE_KEY = "pwa_frappe_fcm_token";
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

function isSnoozed() {
	return Number(storageGet(SNOOZE_STORAGE_KEY) || 0) > Date.now();
}

function snooze() {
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

function registerToken(fcmSettings, registration) {
	if (!firebase.apps.length) {
		firebase.initializeApp(fcmSettings.config);
	}
	const messaging = firebase.messaging();

	return messaging
		.getToken({
			vapidKey: fcmSettings.vapid_public_key,
			serviceWorkerRegistration: registration,
		})
		.then(function (token) {
			if (!token) {
				return;
			}
			if (storageGet(TOKEN_STORAGE_KEY) === token) {
				return;
			}
			return frappe
				.xcall("pwa_frappe.fcm.subscribe", { fcm_token: token })
				.then(function () {
					storageSet(TOKEN_STORAGE_KEY, token);
				});
		});
}

function askPermissionWithButton(onGranted) {
	if (isSnoozed()) {
		return;
	}
	const dialog = new frappe.ui.Dialog({
		title: __("Enable notifications"),
		fields: [
			{
				fieldtype: "HTML",
				options: `<p>${__(
					"Get a notification on this device when you are mentioned, assigned or sent an alert.",
				)}</p>`,
			},
		],
		primary_action_label: __("Enable"),
		primary_action() {
			dialog.hide();
			// Called directly from the tap, as Safari requires.
			Notification.requestPermission().then(function (permission) {
				if (permission === "granted") {
					onGranted();
				}
			});
		},
		secondary_action_label: __("Not now"),
		secondary_action() {
			snooze();
			dialog.hide();
		},
	});
	dialog.show();
}

function showIosInstallHint() {
	if (isSnoozed()) {
		return;
	}
	snooze();
	frappe.show_alert(
		{
			message: __(
				"To get notifications on iPhone or iPad, add this app to your Home Screen: Share, then Add to Home Screen. {0}",
				[`<a href="/install">${__("How to install")}</a>`],
			),
			indicator: "blue",
		},
		15,
	);
}

function initializeFcm() {
	if (!("serviceWorker" in navigator)) {
		return;
	}

	frappe
		.xcall("pwa_frappe.fcm.get_fcm_config")
		.then(function (fcmSettings) {
			if (!fcmSettings || !fcmSettings.config || !fcmSettings.vapid_public_key) {
				return;
			}

			// Push on iOS works only in the app added to the Home Screen.
			if (isIos() && !isStandalone()) {
				showIosInstallHint();
				return;
			}
			if (!("Notification" in window) || !("PushManager" in window)) {
				return;
			}
			if (Notification.permission === "denied") {
				return;
			}

			return loadFirebaseCompatSdk()
				.then(function () {
					return Promise.resolve(firebase.messaging.isSupported());
				})
				.then(function (supported) {
					if (!supported) {
						console.log("[FCM] Push messaging is not supported in this browser");
						return;
					}
					return navigator.serviceWorker
						.register("/sw.js")
						.then(function (registration) {
							const register = function () {
								return registerToken(fcmSettings, registration).catch(
									function (err) {
										console.log(
											"[FCM] Could not register for push:",
											err.message || err,
										);
									},
								);
							};

							if (Notification.permission === "granted") {
								return register();
							}
							if (needsUserGesture()) {
								askPermissionWithButton(register);
								return;
							}
							return Notification.requestPermission().then(function (permission) {
								if (permission === "granted") {
									return register();
								}
							});
						});
				});
		})
		.catch(function (err) {
			console.log("[FCM] Push notifications not initialized:", err.message || err);
		});
}

function start() {
	if (typeof frappe === "undefined" || !frappe.session || frappe.session.user === "Guest") {
		return;
	}
	initializeFcm();
}

if (document.readyState === "loading") {
	document.addEventListener("DOMContentLoaded", start);
} else {
	start();
}
