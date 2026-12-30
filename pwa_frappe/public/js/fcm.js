// Copyright (c) 2026, Md Omar Faruk and contributors
// For license information, please see license.txt
//
// Registers the browser of the current desk user for push notifications (push_device.js), so
// `Notification Log` entries created by `pwa_frappe.fcm.send_push_notification` can reach them even
// when the desk tab is closed. The service worker (www/sw.js) shows every push, also while the
// desk is open, so the page does not show its own copy.

import { isSnoozed, setupPush, snooze } from "./push_device.js";

function askWithButton(onTap) {
	const dialog = new frappe.ui.Dialog({
		title: __("Enable notifications"),
		fields: [
			{
				fieldtype: "HTML",
				options: `<p>${__(
					"Get a notification on this device when you are mentioned, assigned or sent an alert."
				)}</p>`,
			},
		],
		primary_action_label: __("Enable"),
		primary_action() {
			dialog.hide();
			onTap();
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
				[`<a href="/install">${__("How to install")}</a>`]
			),
			indicator: "blue",
		},
		15
	);
}

function start() {
	if (typeof frappe === "undefined" || !frappe.session || frappe.session.user === "Guest") {
		return;
	}
	setupPush({
		call: (method, args) =>
			frappe.xcall("pwa_frappe.fcm." + method, args, method === "get_fcm_config" ? "GET" : "POST"),
		askWithButton,
		onIosBrowser: showIosInstallHint,
	});
}

if (document.readyState === "loading") {
	document.addEventListener("DOMContentLoaded", start);
} else {
	start();
}
