# Copyright (c) 2026, Md Omar Faruk and Contributors
# See license.txt

import json

import frappe
from frappe.tests import IntegrationTestCase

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

		frappe.db.set_single_value("Web App Manifest", "configure_desk", 0)
		bootinfo = frappe._dict()
		boot_session(bootinfo)
		self.assertFalse(bootinfo.pwa_frappe["configure_desk"])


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
