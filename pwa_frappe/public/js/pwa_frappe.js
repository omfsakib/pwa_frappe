import { initInstallPrompt } from "./install_prompt.js";
import { addHomeScreenTags, ensureManifestLink } from "./pwa_head.js";

function setupDeskManifest() {
	const settings = (frappe.boot && frappe.boot.pwa_frappe) || {};
	if (!settings.configure_desk) {
		return;
	}
	ensureManifestLink();
	addHomeScreenTags({ title: settings.name, icon: settings.icon });
	initInstallPrompt({ name: settings.name, icon: settings.icon });
}

if (document.readyState === "loading") {
	document.addEventListener("DOMContentLoaded", setupDeskManifest);
} else {
	setupDeskManifest();
}
