// Compact install dialog shared by desk and website pages.
// Shows on each page load if the app is not already running as an installed PWA:
// - Android / Desktop Chrome/Edge: uses the captured `beforeinstallprompt` event.
// - iOS / iPadOS: shows a concise Share -> Add to Home Screen guide.

import { isIos, isStandalone, pickAppleTouchIcon } from "./pwa_head.js";

const STYLE_ID = "pwa-frappe-install-style";
const DIALOG_ID = "pwa-frappe-install-dialog";

const SHARE_ICON_SVG =
	'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" ' +
	'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
	'<path d="M12 3v12"/><path d="m8 7 4-4 4 4"/>' +
	'<path d="M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6"/></svg>';

const ADD_ICON_SVG =
	'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" ' +
	'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
	'<rect x="3" y="3" width="18" height="18" rx="4"/>' +
	'<path d="M12 8v8"/><path d="M8 12h8"/></svg>';

const STYLES = `
#${DIALOG_ID} {
	position: fixed;
	z-index: 1950;
	left: 16px;
	right: 16px;
	bottom: calc(env(safe-area-inset-bottom, 0px) + 16px);
	max-width: 360px;
	margin: 0 auto;
	padding: 12px 14px;
	border-radius: 12px;
	border: 1px solid var(--border-color, #e2e6ea);
	background: var(--card-bg, #ffffff);
	color: var(--text-color, #1f272e);
	box-shadow: 0 10px 30px rgba(0, 0, 0, 0.16);
	font-size: 13px;
	line-height: 1.45;
	font-family: inherit;
}
@media (min-width: 640px) {
	#${DIALOG_ID} {
		left: auto;
		right: 20px;
		margin: 0;
	}
	#${DIALOG_ID}[dir="rtl"] {
		right: auto;
		left: 20px;
	}
}
#${DIALOG_ID} .pwa-install-row {
	display: flex;
	align-items: flex-start;
	gap: 10px;
}
#${DIALOG_ID} .pwa-install-icon {
	width: 38px;
	height: 38px;
	border-radius: 9px;
	object-fit: cover;
	flex-shrink: 0;
	border: 1px solid var(--border-color, #e2e6ea);
}
#${DIALOG_ID} .pwa-install-body {
	flex: 1;
	min-width: 0;
}
#${DIALOG_ID} .pwa-install-title {
	font-weight: 600;
	font-size: 14px;
	margin: 0 0 2px;
	color: var(--heading-color, var(--text-color, #1f272e));
}
#${DIALOG_ID} .pwa-install-desc {
	margin: 0;
	color: var(--text-muted, #5d6a75);
	font-size: 12.5px;
}
#${DIALOG_ID} .pwa-install-steps {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 4px 6px;
	margin-top: 4px;
	color: var(--text-muted, #5d6a75);
	font-size: 12.5px;
}
#${DIALOG_ID} .pwa-install-chip {
	display: inline-flex;
	align-items: center;
	gap: 3px;
	padding: 1px 6px;
	border-radius: 6px;
	background: var(--subtle-accent, #f3f5f7);
	color: var(--text-color, #1f272e);
	font-weight: 500;
}
#${DIALOG_ID} .pwa-install-close {
	border: 0;
	background: transparent;
	color: var(--text-muted, #687178);
	font-size: 18px;
	line-height: 1;
	padding: 0 2px;
	cursor: pointer;
	flex-shrink: 0;
}
#${DIALOG_ID} .pwa-install-actions {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 8px;
	margin-top: 10px;
}
#${DIALOG_ID} .pwa-install-btn {
	border-radius: 8px;
	padding: 5px 12px;
	font-size: 12.5px;
	font-weight: 500;
	cursor: pointer;
	border: 1px solid var(--border-color, #d1d8dd);
	background: transparent;
	color: var(--text-color, #1f272e);
}
#${DIALOG_ID} .pwa-install-btn-primary {
	background: var(--btn-primary, #171717);
	border-color: var(--btn-primary, #171717);
	color: var(--neutral, #ffffff);
}
#${DIALOG_ID} .pwa-install-link {
	margin-inline-end: auto;
	font-size: 12px;
	color: var(--text-muted, #5d6a75);
	text-decoration: underline;
}
`;

let started = false;
let dismissed = false;
let deferredPrompt = null;

function t(text, replace) {
	if (typeof window.__ === "function") {
		return window.__(text, replace);
	}
	if (!replace || !replace.length) {
		return text;
	}
	return text.replace(/\{(\d+)\}/g, (_, index) => replace[Number(index)] ?? "");
}

function isInstallPage() {
	return window.location.pathname.replace(/\/+$/, "") === "/install";
}

function ensureStyles() {
	if (document.getElementById(STYLE_ID)) {
		return;
	}
	const style = document.createElement("style");
	style.id = STYLE_ID;
	style.textContent = STYLES;
	document.head.appendChild(style);
}

function readMetaFromHead() {
	const titleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]');
	const iconLink = document.querySelector('link[rel="apple-touch-icon"]');
	return {
		name: titleMeta ? titleMeta.getAttribute("content") : "",
		icon: iconLink ? iconLink.getAttribute("href") : "",
	};
}

function resolveAppMeta(preset) {
	const head = readMetaFromHead();
	const name = (preset && preset.name) || head.name;
	const icon = (preset && preset.icon) || head.icon;
	if (name && icon) {
		return Promise.resolve({ name, icon });
	}
	const manifestLink = document.querySelector('link[rel="manifest"]');
	if (!manifestLink) {
		return Promise.resolve({ name: name || document.title || "", icon: icon || "" });
	}
	return fetch(manifestLink.href, { credentials: "same-origin" })
		.then((res) => (res.ok ? res.json() : null))
		.then((manifest) => ({
			name: name || (manifest && (manifest.short_name || manifest.name)) || "",
			icon: icon || (manifest && pickAppleTouchIcon(manifest.icons)) || "",
		}))
		.catch(() => ({ name: name || "", icon: icon || "" }));
}

function removeDialog() {
	const existing = document.getElementById(DIALOG_ID);
	if (existing) {
		existing.remove();
	}
	document.removeEventListener("keydown", onKeyDown);
}

function dismiss() {
	dismissed = true;
	removeDialog();
}

function onKeyDown(event) {
	if (event.key === "Escape") {
		dismiss();
	}
}

function createChip(iconSvg, label) {
	const chip = document.createElement("span");
	chip.className = "pwa-install-chip";
	chip.innerHTML = iconSvg;
	const text = document.createElement("span");
	text.textContent = label;
	chip.appendChild(text);
	return chip;
}

function buildBody(meta, mode) {
	const body = document.createElement("div");
	body.className = "pwa-install-body";

	const title = document.createElement("div");
	title.className = "pwa-install-title";
	title.textContent = meta.name ? t("Install {0}", [meta.name]) : t("Install app");
	body.appendChild(title);

	if (mode === "ios") {
		const desc = document.createElement("div");
		desc.className = "pwa-install-desc";
		desc.textContent = t("Add this app to your Home Screen:");
		body.appendChild(desc);

		const steps = document.createElement("div");
		steps.className = "pwa-install-steps";
		steps.appendChild(createChip(SHARE_ICON_SVG, t("Share")));
		const arrow = document.createElement("span");
		arrow.textContent = "→";
		steps.appendChild(arrow);
		steps.appendChild(createChip(ADD_ICON_SVG, t("Add to Home Screen")));
		body.appendChild(steps);
	} else {
		const desc = document.createElement("p");
		desc.className = "pwa-install-desc";
		desc.textContent = t("Add to your home screen for quick access.");
		body.appendChild(desc);
	}

	return body;
}

function buildActions(mode) {
	const actions = document.createElement("div");
	actions.className = "pwa-install-actions";

	if (mode === "ios") {
		const link = document.createElement("a");
		link.className = "pwa-install-link";
		link.href = "/install";
		link.textContent = t("How to install");
		actions.appendChild(link);
	}

	const notNow = document.createElement("button");
	notNow.type = "button";
	notNow.className = "pwa-install-btn";
	notNow.textContent = mode === "ios" ? t("Got it") : t("Not now");
	notNow.addEventListener("click", dismiss);
	actions.appendChild(notNow);

	if (mode === "prompt") {
		const installBtn = document.createElement("button");
		installBtn.type = "button";
		installBtn.className = "pwa-install-btn pwa-install-btn-primary";
		installBtn.textContent = t("Install");
		installBtn.addEventListener("click", () => {
			if (!deferredPrompt) {
				dismiss();
				return;
			}
			const promptEvent = deferredPrompt;
			deferredPrompt = null;
			promptEvent.prompt();
			promptEvent.userChoice
				.catch(() => {})
				.finally(() => dismiss());
		});
		actions.appendChild(installBtn);
	}

	return actions;
}

function showDialog(meta, mode) {
	if (isStandalone() || dismissed || isInstallPage()) {
		return;
	}
	if (document.getElementById(DIALOG_ID)) {
		return;
	}

	ensureStyles();

	const card = document.createElement("div");
	card.id = DIALOG_ID;
	card.setAttribute("role", "dialog");
	card.setAttribute("aria-modal", "false");
	card.setAttribute("aria-label", meta.name ? t("Install {0}", [meta.name]) : t("Install app"));
	card.dir = document.documentElement.dir === "rtl" ? "rtl" : "ltr";

	const row = document.createElement("div");
	row.className = "pwa-install-row";

	if (meta.icon) {
		const img = document.createElement("img");
		img.className = "pwa-install-icon";
		img.src = meta.icon;
		img.alt = "";
		img.addEventListener("error", () => img.remove());
		row.appendChild(img);
	}

	row.appendChild(buildBody(meta, mode));

	const closeBtn = document.createElement("button");
	closeBtn.type = "button";
	closeBtn.className = "pwa-install-close";
	closeBtn.setAttribute("aria-label", t("Close"));
	closeBtn.textContent = "×";
	closeBtn.addEventListener("click", dismiss);
	row.appendChild(closeBtn);

	card.appendChild(row);
	card.appendChild(buildActions(mode));
	document.body.appendChild(card);
	document.addEventListener("keydown", onKeyDown);
}

export function initInstallPrompt(preset) {
	if (started || isStandalone() || isInstallPage()) {
		return;
	}
	started = true;

	window.addEventListener("appinstalled", () => {
		deferredPrompt = null;
		dismiss();
	});

	window.addEventListener("beforeinstallprompt", (event) => {
		event.preventDefault();
		if (isStandalone() || dismissed || isInstallPage()) {
			return;
		}
		deferredPrompt = event;
		resolveAppMeta(preset).then((meta) => showDialog(meta, "prompt"));
	});

	if (isIos()) {
		resolveAppMeta(preset).then((meta) => showDialog(meta, "ios"));
	}
}
