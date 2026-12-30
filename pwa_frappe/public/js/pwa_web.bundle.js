// Website pages (login, portal): the manifest link comes from Website Settings > Head HTML
// ("Automatically configure PWA" button). Add the iOS home screen tags next to it.
import { addHomeScreenTags } from "./pwa_head.js";

if (document.readyState === "loading") {
	document.addEventListener("DOMContentLoaded", addHomeScreenTags);
} else {
	addHomeScreenTags();
}
