# Copyright (c) 2026, Md Omar Faruk and Contributors
# See license.txt

"""Server-side PWA head tags so iOS Safari sees icons and titles on first paint."""

import re

import frappe
from frappe.utils import escape_html

from pwa_frappe.www.manifest import get_manifest

DESK_PREFIXES = ("/app", "/desk")
PREFERRED_APPLE_ICON_SIZE = 180


def _icon_max_size(icon: dict) -> int:
	sizes = str(icon.get("sizes") or "").split()
	parsed = []
	for size in sizes:
		if size == "any":
			parsed.append(1024)
			continue
		match = re.match(r"^(\d+)", size)
		parsed.append(int(match.group(1)) if match else 0)
	return max(parsed, default=0)


def _is_ios_compatible_icon(icon: dict) -> bool:
	if not icon or not icon.get("src"):
		return False
	icon_type = str(icon.get("type") or "")
	src = str(icon.get("src") or "")
	if re.search(r"svg", icon_type, re.IGNORECASE):
		return False
	return not re.search(r"\.svg($|\?)", src, re.IGNORECASE)


def get_apple_touch_icons(icons: list[dict] | None) -> list[dict]:
	"""Unique non-SVG icons sorted for Apple touch icon links (180px preferred, else largest)."""
	usable = [icon for icon in (icons or []) if _is_ios_compatible_icon(icon)]
	usable.sort(
		key=lambda icon: (
			0 if _icon_max_size(icon) == PREFERRED_APPLE_ICON_SIZE else 1,
			-_icon_max_size(icon),
		)
	)
	seen = set()
	unique = []
	for icon in usable:
		src = icon["src"]
		if src in seen:
			continue
		seen.add(src)
		unique.append({"src": src, "sizes": str(icon.get("sizes") or "").strip()})
	return unique


def pick_apple_touch_icon(icons: list[dict] | None) -> str | None:
	candidates = get_apple_touch_icons(icons)
	return candidates[0]["src"] if candidates else None


def get_pwa_meta() -> dict:
	manifest = get_manifest()
	icons = get_apple_touch_icons(manifest.get("icons"))
	title = manifest.get("short_name") or manifest.get("name") or ""
	return {
		"name": title,
		"full_name": manifest.get("name") or title,
		"icon": icons[0]["src"] if icons else None,
		"apple_touch_icons": icons,
		"theme_color": manifest.get("theme_color") or "",
		"configure_desk": bool(frappe.db.get_single_value("Web App Manifest", "configure_desk")),
	}


def build_head_tags(
	existing_html: str = "",
	meta: dict | None = None,
	include_manifest: bool = False,
) -> str:
	"""Build missing PWA/iOS meta and link tags as HTML."""
	meta = meta or get_pwa_meta()
	existing = existing_html or ""
	tags = []

	if include_manifest and 'rel="manifest"' not in existing and "rel='manifest'" not in existing:
		tags.append('<link rel="manifest" href="/manifest.json">')

	if 'name="mobile-web-app-capable"' not in existing:
		tags.append('<meta name="mobile-web-app-capable" content="yes">')

	if 'name="apple-mobile-web-app-capable"' not in existing:
		tags.append('<meta name="apple-mobile-web-app-capable" content="yes">')

	if meta.get("name") and 'name="apple-mobile-web-app-title"' not in existing:
		tags.append(f'<meta name="apple-mobile-web-app-title" content="{escape_html(meta["name"])}">')

	if meta.get("theme_color") and 'name="theme-color"' not in existing:
		tags.append(f'<meta name="theme-color" content="{escape_html(meta["theme_color"])}">')

	if 'rel="apple-touch-icon"' not in existing and "rel='apple-touch-icon'" not in existing:
		primary = meta.get("icon")
		if primary:
			tags.append(f'<link rel="apple-touch-icon" href="{escape_html(primary)}">')
		for icon in meta.get("apple_touch_icons") or []:
			sizes = icon.get("sizes")
			if sizes and sizes != "any":
				tags.append(
					f'<link rel="apple-touch-icon" sizes="{escape_html(sizes)}" '
					f'href="{escape_html(icon["src"])}">'
				)

	return "\n".join(tags)


def update_website_context(context):
	"""Append iOS home screen tags server-side on website pages that link the manifest."""
	head_html = context.get("head_html") or ""
	if 'rel="manifest"' not in head_html and "rel='manifest'" not in head_html:
		return

	tags = build_head_tags(existing_html=head_html)
	if tags:
		context.head_html = f"{head_html}\n{tags}".strip()


def _is_desk_html_response(request, response) -> bool:
	if not request or not response:
		return False
	if response.status_code != 200 or response.mimetype != "text/html":
		return False
	if getattr(response, "direct_passthrough", False) or getattr(response, "is_streamed", False):
		return False
	path = (request.path or "").rstrip("/") or "/"
	return any(path == prefix or path.startswith(prefix + "/") for prefix in DESK_PREFIXES)


def inject_desk_head_tags(response=None, request=None):
	"""Inject manifest and iOS touch icon tags into desk HTML responses when enabled."""
	if not _is_desk_html_response(request, response):
		return

	meta = get_pwa_meta()
	if not meta.get("configure_desk"):
		return

	html = response.get_data(as_text=True)
	close_head = "</head>"
	if close_head not in html:
		return

	head_part = html.split(close_head, 1)[0]
	tags = build_head_tags(existing_html=head_part, meta=meta, include_manifest=True)
	if not tags:
		return

	response.set_data(html.replace(close_head, f"\n{tags}\n{close_head}", 1))
