# Copyright (c) 2021, Md Omar Faruk and Contributors
# See license.txt


import json

import frappe

no_sitemap = 1
base_template_path = "templates/www/manifest.json"

DEFAULT_ICONS = [{"src": "/assets/frappe/images/favicon.png", "sizes": "128x128", "type": "image/png"}]


def _rows(doctype: str, fields: list[str], parent: str) -> list[dict]:
	"""Child rows of the manifest without their empty optional fields."""
	rows = frappe.get_all(
		doctype,
		fields=fields,
		filters={"parenttype": "Web App Manifest", "parent": parent},
		order_by="idx asc",
	)
	return [{key: value for key, value in row.items() if value not in (None, "")} for row in rows]


def get_manifest() -> dict:
	pwa_manifest = frappe.db.get_singles_dict("Web App Manifest")
	manifest = {"name": pwa_manifest.app_name or "Frappe Progressive Web Application"}

	for key in (
		"short_name",
		"theme_color",
		"background_color",
		"scope",
		"start_url",
		"iarc_rating_id",
		"description",
		"display",
		"orientation",
		"dir",
		"lang",
	):
		if pwa_manifest.get(key):
			manifest[key] = pwa_manifest.get(key)

	# A stable id lets browsers recognise the installed app when start_url changes.
	manifest["id"] = manifest.get("start_url") or "/"

	manifest["icons"] = (
		_rows("Web App Manifest Icon", ["src", "sizes", "type"], pwa_manifest.name) or DEFAULT_ICONS
	)

	categories = frappe.get_all(
		"Web App Manifest Category",
		pluck="category",
		filters={"parenttype": "Web App Manifest", "parent": pwa_manifest.name},
	)
	if categories:
		manifest["categories"] = categories

	screenshots = _rows(
		"Web App Manifest Screenshot", ["src", "sizes", "type", "form_factor"], pwa_manifest.name
	)
	if screenshots:
		manifest["screenshots"] = screenshots

	related = _rows("Web App Manifest Related Application", ["platform", "url", "id"], pwa_manifest.name)
	if related:
		manifest["related_applications"] = related
	manifest["prefer_related_applications"] = bool(int(pwa_manifest.prefer_related_applications or 0))

	return manifest


def get_context(context):
	context.manifest_json = json.dumps(get_manifest(), indent=2, ensure_ascii=False)
