// Website pages (login, portal): the manifest link comes from Website Settings > Head HTML
// ("Automatically configure PWA" button). Keep iOS home screen tags in sync and offer a
// compact first-load install dialog when the app is not installed yet.
import { initInstallPrompt } from "./install_prompt.js";
import { addHomeScreenTags } from "./pwa_head.js";

function setupWebPwa() {
	if (!document.querySelector('link[rel="manifest"]')) {
		return;
	}
	addHomeScreenTags();
	initInstallPrompt();
}

if (document.readyState === "loading") {
	document.addEventListener("DOMContentLoaded", setupWebPwa);
} else {
	setupWebPwa();
}
