// Adds the tags browsers read when the user installs the site as an app.
//
// iOS Safari ignores most of the web app manifest when "Add to Home Screen" is tapped: it takes
// the icon from <link rel="apple-touch-icon"> and opens the app full screen only with the
// apple-mobile-web-app-capable meta. Safari reads these tags when the user taps "Add to Home
// Screen", so adding them after the page has loaded is enough.

function addTag(tagName, attributes) {
	const tag = document.createElement(tagName);
	Object.keys(attributes).forEach((key) => tag.setAttribute(key, attributes[key]));
	document.head.appendChild(tag);
}

function ensureMeta(name, content) {
	if (content && !document.querySelector(`meta[name="${name}"]`)) {
		addTag("meta", { name, content });
	}
}

function iconSize(icon) {
	// "192x192 512x512" -> 512; "any" (SVG) counts as large.
	return Math.max(
		0,
		...String(icon.sizes || "")
			.split(/\s+/)
			.map((size) => (size === "any" ? 1024 : parseInt(size, 10) || 0)),
	);
}

export function pickAppleTouchIcon(icons) {
	// iOS does not use SVG home screen icons; prefer 180x180, else largest available.
	const usable = (icons || []).filter(
		(icon) =>
			icon && icon.src && !/svg/i.test(icon.type || "") && !/\.svg($|\?)/i.test(icon.src),
	);
	usable.sort((a, b) => {
		const sizeA = iconSize(a);
		const sizeB = iconSize(b);
		const exactA = sizeA === 180 ? 0 : 1;
		const exactB = sizeB === 180 ? 0 : 1;
		return exactA - exactB || sizeB - sizeA;
	});
	return usable.length ? usable[0].src : null;
}

export function ensureManifestLink() {
	if (!document.querySelector('link[rel="manifest"]')) {
		addTag("link", { rel: "manifest", href: "/manifest.json" });
	}
}

function applyHomeScreenTags(title, icon) {
	ensureMeta("apple-mobile-web-app-title", title);
	if (icon && !document.querySelector('link[rel="apple-touch-icon"]')) {
		addTag("link", { rel: "apple-touch-icon", href: icon });
	}
}

export function addHomeScreenTags(preset) {
	const manifestLink = document.querySelector('link[rel="manifest"]');
	if (!manifestLink) {
		return Promise.resolve();
	}

	ensureMeta("mobile-web-app-capable", "yes");
	ensureMeta("apple-mobile-web-app-capable", "yes");

	if (preset && (preset.title || preset.icon)) {
		applyHomeScreenTags(preset.title, preset.icon);
		return Promise.resolve(preset);
	}

	return fetch(manifestLink.href, { credentials: "same-origin" })
		.then((response) => (response.ok ? response.json() : null))
		.then((manifest) => {
			if (!manifest) {
				return null;
			}
			const result = {
				title: manifest.short_name || manifest.name,
				icon: pickAppleTouchIcon(manifest.icons),
			};
			applyHomeScreenTags(result.title, result.icon);
			return result;
		})
		.catch((err) => {
			console.log("[PWA] Could not read the web app manifest:", err);
			return null;
		});
}

export function isIos() {
	// iPadOS 13+ reports itself as a Mac with a touch screen.
	return (
		/iPad|iPhone|iPod/.test(navigator.userAgent) ||
		(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
	);
}

export function isStandalone() {
	return (
		window.navigator.standalone === true ||
		(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
		(window.matchMedia && window.matchMedia("(display-mode: fullscreen)").matches)
	);
}
