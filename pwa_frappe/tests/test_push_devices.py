# Copyright (c) 2026, Md Omar Faruk and Contributors
# See license.txt

"""A device (browser token) belongs to the last person who logged in on it (fcm.subscribe, forget_device)."""

from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from pwa_frappe import fcm

FIRST, SECOND = "pwa.first@example.com", "pwa.second@example.com"
TOKEN = "test-device-token"


class TestPushDevices(IntegrationTestCase):
	def setUp(self):
		for email in (FIRST, SECOND):
			if not frappe.db.exists("User", email):
				frappe.get_doc(
					{"doctype": "User", "email": email, "first_name": email, "send_welcome_email": 0}
				).insert(ignore_permissions=True)
		# subscribe commits for real requests: not in a test
		patcher = patch.object(frappe.db, "commit")
		patcher.start()
		self.addCleanup(patcher.stop)

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def subscribe(self, user, sid="sid-1", token=TOKEN, **data):
		with self.set_user(user):
			frappe.session.sid = sid
			frappe.session.data = frappe._dict(data)
			return fcm.subscribe(token)

	def logout(self, user, sid):
		with self.set_user(user):
			frappe.session.sid = sid
			fcm.forget_device()

	def owners(self, token=TOKEN):
		return frappe.get_all("FCM User Token", filters={"fcm_token": token}, pluck="user")

	def test_last_login_owns_the_device(self):
		self.subscribe(FIRST)
		self.subscribe(FIRST)
		self.assertEqual(self.owners(), [FIRST])
		self.subscribe(SECOND)
		self.assertEqual(self.owners(), [SECOND])
		self.subscribe(FIRST)
		self.assertEqual(self.owners(), [FIRST])

	def test_other_devices_are_kept(self):
		self.subscribe(FIRST, token="phone")
		self.subscribe(FIRST, token="computer")
		self.subscribe(SECOND, token="phone")
		self.assertEqual((self.owners("phone"), self.owners("computer")), ([SECOND], [FIRST]))

	def test_logout_forgets_only_this_device(self):
		self.subscribe(FIRST, sid="a", token="phone")
		self.subscribe(FIRST, sid="b", token="computer")
		self.logout(FIRST, "a")
		self.assertEqual((self.owners("phone"), self.owners("computer")), ([], [FIRST]))

	def test_new_login_updates_the_session(self):
		self.subscribe(FIRST, sid="old")
		self.subscribe(FIRST, sid="new")
		self.logout(FIRST, "old")
		self.assertEqual(self.owners(), [FIRST])
		self.logout(FIRST, "new")
		self.assertEqual(self.owners(), [])

	def test_device_stays_with_the_administrator_acting_as_someone(self):
		self.subscribe(FIRST)
		self.assertFalse(self.subscribe(SECOND, impersonated_by=FIRST)["success"])
		self.assertEqual(self.owners(), [FIRST])

	def test_session_id_is_not_stored_and_guest_refused(self):
		self.subscribe(FIRST, sid="secret-sid")
		key = frappe.db.get_value("FCM User Token", {"fcm_token": TOKEN}, "session_key")
		self.assertNotIn("secret-sid", key)
		with self.assertRaises(frappe.PermissionError):
			self.subscribe("Guest")

	def test_logout_runs_it(self):
		self.assertIn("pwa_frappe.fcm.forget_device", frappe.get_hooks("on_logout"))

	def test_worker_never_takes_over_open_pages(self):
		"""Raven showed "Raven was updated" when our worker claimed its page (2026-12-20)."""
		with open(frappe.get_app_path("pwa_frappe", "www", "sw.js")) as source:
			code = "\n".join(line for line in source if not line.strip().startswith("//"))
		self.assertNotIn("clients.claim", code)

	def test_devices_change_only_by_post(self):
		"""A GET skips the CSRF check: a link with someone's token would move the reader's notifications there."""
		for method in (fcm.subscribe, fcm.unsubscribe):
			self.assertEqual(list(frappe.allowed_http_methods_for_whitelisted_func[method]), ["POST"])
