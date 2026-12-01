# Copyright (c) 2026, Md Omar Faruk and contributors
# For license information, please see license.txt

import frappe


def boot_session(bootinfo):
	"""Tell the desk whether to link the web app manifest, so it does not need an extra request."""
	bootinfo.pwa_frappe = {
		"configure_desk": bool(frappe.db.get_single_value("Web App Manifest", "configure_desk")),
	}
