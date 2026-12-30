# Copyright (c) 2026, Md Omar Faruk and Contributors
# See license.txt

import json

from unittest.mock import MagicMock

import frappe
from frappe.tests import IntegrationTestCase

from pwa_frappe import pwa_meta
from pwa_frappe.boot import boot_session
from pwa_frappe.fcm import build_fcm_message
from pwa_frappe.www import manifest as manifest_page
from pwa_frappe.www import sw as sw_page


class TestManifest(IntegrationTestCase):
	def setUp(self):
		self.manifest = frappe.get_single("Web App Manifest")
		self.saved = self.manifest.as_dict()

	def tearDown(self):
		frappe.db.rollback()

	def test_names_with_quotes_stay_valid_json(self):
		self.manifest.app_name = 'Acme "Field" App'
		self.manifest.short_name = "Acme\\App"
		self.manifest.set("icons", [])
		self.manifest.save(ignore_permissions=True)

		context = frappe._dict()
		manifest_page.get_context(context)
		manifest = json.loads(context.manifest_json)

		self.assertEqual(manifest["name"], 'Acme "Field" App')
		self.assertEqual(manifest["short_name"], "Acme\\App")
		self.assertIn("id", manifest)
		self.assertIs(manifest["prefer_related_applications"], False)

	def test_default_icon_when_none_set(self):
		self.manifest.set("icons", [])
		self.manifest.save(ignore_permissions=True)

		manifest = manifest_page.get_manifest()
		self.assertEqual(manifest["icons"], manifest_page.DEFAULT_ICONS)

	def test_icons_drop_empty_fields(self):
		self.manifest.set("icons", [])
		self.manifest.append("icons", {"icon": "App icon", "src": "/files/icon-512.png", "sizes": "512x512"})
		self.manifest.save(ignore_permissions=True)

		icons = manifest_page.get_manifest()["icons"]
		self.assertEqual(icons, [{"src": "/files/icon-512.png", "sizes": "512x512"}])


class TestBoot(IntegrationTestCase):
	def tearDown(self):
		frappe.db.rollback()

	def test_boot_tells_desk_whether_to_link_manifest(self):
		frappe.db.set_single_value("Web App Manifest", "configure_desk", 1)
		bootinfo = frappe._dict()
		boot_session(bootinfo)
		self.assertTrue(bootinfo.pwa_frappe["configure_desk"])
		self.assertIn("name", bootinfo.pwa_frappe)
		self.assertIn("icon", bootinfo.pwa_frappe)

		frappe.db.set_single_value("Web App Manifest", "configure_desk", 0)
		bootinfo = frappe._dict()
		boot_session(bootinfo)
		self.assertFalse(bootinfo.pwa_frappe["configure_desk"])


class TestPwaMeta(IntegrationTestCase):
	def tearDown(self):
		frappe.db.rollback()

	def test_pick_apple_touch_icon_prefers_180_and_skips_svg(self):
		icons = [
			{"src": "/files/logo.svg", "sizes": "any", "type": "image/svg+xml"},
			{"src": "/files/icon-512.png", "sizes": "512x512", "type": "image/png"},
			{"src": "/files/icon-180.png", "sizes": "180x180", "type": "image/png"},
		]
		self.assertEqual(pwa_meta.pick_apple_touch_icon(icons), "/files/icon-180.png")
		self.assertEqual(
			pwa_meta.pick_apple_touch_icon(icons[:2]),
			"/files/icon-512.png",
		)
		self.assertIsNone(pwa_meta.pick_apple_touch_icon(icons[:1]))

	def test_build_head_tags_escapes_and_avoids_duplicates(self):
		meta = {
			"name": 'Acme "App"',
			"icon": "/files/icon-512.png",
			"apple_touch_icons": [{"src": "/files/icon-512.png", "sizes": "512x512"}],
			"theme_color": "#036D84",
		}
		tags = pwa_meta.build_head_tags(existing_html='<link rel="manifest" href="/manifest.json">', meta=meta, include_manifest=True)
		self.assertNotIn('rel="manifest"', tags)
		self.assertIn('content="Acme &quot;App&quot;"', tags)
		self.assertIn('<link rel="apple-touch-icon" href="/files/icon-512.png">', tags)
		self.assertIn('<link rel="apple-touch-icon" sizes="512x512" href="/files/icon-512.png">', tags)
		self.assertIn('<meta name="apple-mobile-web-app-capable" content="yes">', tags)

	def test_update_website_context_requires_manifest_link(self):
		manifest = frappe.get_single("Web App Manifest")
		manifest.set("icons", [])
		manifest.append("icons", {"icon": "App icon", "src": "/files/ios-180.png", "sizes": "180x180", "type": "image/png"})
		manifest.save(ignore_permissions=True)

		no_manifest_ctx = frappe._dict(head_html="")
		pwa_meta.update_website_context(no_manifest_ctx)
		self.assertEqual(no_manifest_ctx.head_html, "")

		with_manifest_ctx = frappe._dict(head_html='<link href="/manifest.json" rel="manifest">')
		pwa_meta.update_website_context(with_manifest_ctx)
		self.assertIn('<link rel="apple-touch-icon" href="/files/ios-180.png">', with_manifest_ctx.head_html)

	def test_inject_desk_head_tags_respects_configure_desk_and_path(self):
		manifest = frappe.get_single("Web App Manifest")
		manifest.configure_desk = 1
		manifest.set("icons", [])
		manifest.append("icons", {"icon": "App icon", "src": "/files/desk-512.png", "sizes": "512x512", "type": "image/png"})
		manifest.save(ignore_permissions=True)

		def make_response(html="<html><head><title>Desk</title></head><body></body></html>", mimetype="text/html"):
			resp = MagicMock()
			resp.status_code = 200
			resp.mimetype = mimetype
			resp.direct_passthrough = False
			resp.is_streamed = False
			resp.get_data.return_value = html
			return resp

		desk_req = frappe._dict(path="/app/home")
		desk_resp = make_response()
		pwa_meta.inject_desk_head_tags(response=desk_resp, request=desk_req)
		desk_resp.set_data.assert_called_once()
		injected = desk_resp.set_data.call_args[0][0]
		self.assertIn('<link rel="manifest" href="/manifest.json">', injected)
		self.assertIn('<link rel="apple-touch-icon" href="/files/desk-512.png">', injected)

		api_resp = make_response(mimetype="application/json")
		pwa_meta.inject_desk_head_tags(response=api_resp, request=frappe._dict(path="/api/method/ping"))
		api_resp.set_data.assert_not_called()

		frappe.db.set_single_value("Web App Manifest", "configure_desk", 0)
		disabled_resp = make_response()
		pwa_meta.inject_desk_head_tags(response=disabled_resp, request=desk_req)
		disabled_resp.set_data.assert_not_called()


class TestServiceWorker(IntegrationTestCase):
	def test_precache_only_static_files(self):
		# Pages are never cached: Safari refuses cached redirects, and pages carry the session.
		for url in sw_page.get_precache_urls():
			self.assertTrue(url.startswith("/assets/"), url)

	def test_rendered_worker_does_not_precache_pages(self):
		from frappe.website.serve import get_response_content

		frappe.set_user("Guest")
		try:
			content = get_response_content("sw.js")
		finally:
			frappe.set_user("Administrator")

		self.assertIn("'/manifest.json'", content)
		self.assertNotIn("    '/',", content)
		self.assertIn("event.waitUntil(\n        self.registration.showNotification", content)


class TestFcmMessage(IntegrationTestCase):
	def test_message_is_data_only_and_urgent(self):
		message = build_fcm_message("token-1", {"title": "Hi", "body": "There", "count": 3})["message"]

		self.assertEqual(message["token"], "token-1")
		self.assertNotIn("notification", message)
		# FCM rejects data values that are not strings.
		self.assertEqual(message["data"]["count"], "3")
		self.assertEqual(message["webpush"]["headers"]["Urgency"], "high")
