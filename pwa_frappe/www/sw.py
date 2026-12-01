# Copyright (c) 2021, Md Omar Faruk and Contributors
# See license.txt


import frappe
from frappe.utils.jinja_globals import bundled_asset

no_sitemap = 1
base_template_path = "templates/www/sw.js"


def get_precache_urls() -> list[str]:
	"""Static files worth caching at install: the website's own bundles, resolved to their built
	(hashed) paths. Pages are never pre-cached (see sw.js)."""
	hooks = frappe.get_hooks()
	urls = []
	for path in (hooks.web_include_css or []) + (hooks.web_include_js or []):
		try:
			url = bundled_asset(path)
		except Exception:
			continue
		if url and url.startswith("/assets/") and url not in urls:
			urls.append(url)
	return urls


def get_context(context):
	context.precache_urls = get_precache_urls()

	if not context.get("favicon"):
		context["favicon"] = "/assets/frappe/images/favicon.png"

	settings = frappe.get_single("Website Settings")
	if settings.favicon and settings.favicon != "attach_files:":
		context["favicon"] = settings.favicon

	service_worker = frappe.db.get_singles_dict("Service Worker")
	context.sw_version = service_worker.version or 1
