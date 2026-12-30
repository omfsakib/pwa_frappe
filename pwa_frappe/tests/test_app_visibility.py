# Copyright (c) 2026, Md Omar Faruk and Contributors
# See license.txt

import frappe
from frappe.apps import get_apps
from frappe.desk.doctype.desktop_icon.desktop_icon import _has_app_permission
from frappe.tests import IntegrationTestCase

PLAIN_USER = "pwa-plain-user@example.com"
ADMIN_USER = "pwa-system-manager@example.com"


def _make_user(email, roles):
	if not frappe.db.exists("User", email):
		user = frappe.get_doc({"doctype": "User", "email": email, "first_name": email.split("@")[0]})
		user.insert(ignore_permissions=True)
	user = frappe.get_doc("User", email)
	user.add_roles(*roles)
	return email


def _sees_pwa_app(user):
	frappe.set_user(user)
	try:
		# the desk icon of an app is allowed by the same check as its tile on the apps screen
		icon = _has_app_permission(frappe._dict(app="pwa_frappe", label="Pwa Frappe", icon_type="App"))
		tiles = [a for a in get_apps() if a["name"] == "pwa_frappe"]
		return bool(icon), bool(tiles)
	finally:
		frappe.set_user("Administrator")


class TestAppVisibility(IntegrationTestCase):
	def setUp(self):
		_make_user(PLAIN_USER, ["Desk User"] if frappe.db.exists("Role", "Desk User") else ["Blogger"])
		_make_user(ADMIN_USER, ["System Manager"])

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def test_plain_user_does_not_see_the_app(self):
		self.assertEqual(_sees_pwa_app(PLAIN_USER), (False, False))

	def test_system_manager_sees_the_app(self):
		self.assertEqual(_sees_pwa_app(ADMIN_USER), (True, True))
