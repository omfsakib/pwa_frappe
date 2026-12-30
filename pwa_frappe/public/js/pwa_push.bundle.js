// Push notifications on app pages outside the Desk (single-page apps with their own HTML page), for
// people who never open the Desk. The page that loads this sets, for a logged-in user:
//   window.pwa_push_state = { csrf_token, rtl, labels: { text, enable, not_now } }  (labels translated)

import { setupPush, snooze } from "./push_device.js";

const state = window.pwa_push_state;

function call(method, args) {
	return fetch("/api/method/pwa_frappe.fcm." + method, {
		method: "POST",
		headers: {
			Accept: "application/json",
			"Content-Type": "application/json",
			"X-Frappe-CSRF-Token": state.csrf_token,
		},
		body: JSON.stringify(args || {}),
	}).then(function (response) {
		if (!response.ok) {
			throw new Error(method + ": " + response.status);
		}
		return response.json().then((data) => data.message);
	});
}

function button(label, primary, onclick) {
	const node = document.createElement("button");
	node.type = "button";
	node.textContent = label;
	node.style.cssText =
		"border-radius:8px;padding:7px 14px;font:inherit;cursor:pointer;border:1px solid #111;" +
		(primary ? "background:#111;color:#fff" : "background:#fff;color:#111");
	node.addEventListener("click", onclick);
	return node;
}

function askWithButton(onTap) {
	const labels = state.labels || {};
	const card = document.createElement("div");
	card.className = "pwa-push-ask";
	card.setAttribute("role", "dialog");
	card.setAttribute("aria-label", labels.text || "");
	card.dir = state.rtl ? "rtl" : "ltr";
	card.style.cssText =
		"position:fixed;z-index:1900;left:12px;right:12px;margin:0 auto;max-width:420px;" +
		"top:calc(env(safe-area-inset-top, 0px) + 12px);background:#fff;color:#1f272e;font-size:14px;" +
		"border:1px solid #d0d4d9;border-radius:12px;padding:14px;box-shadow:0 8px 30px rgba(0,0,0,.2)";
	const text = document.createElement("div");
	text.textContent = labels.text || "";
	const buttons = document.createElement("div");
	buttons.style.cssText = "display:flex;gap:8px;margin-top:10px";
	buttons.append(
		button(labels.enable, true, function () {
			card.remove();
			onTap();
		}),
		button(labels.not_now, false, function () {
			snooze();
			card.remove();
		})
	);
	card.append(text, buttons);
	document.body.append(card);
}

if (state && !window.pwa_push_started) {
	window.pwa_push_started = true;
	setupPush({ call, askWithButton, alwaysAskWithButton: true });
}
