# Copyright (c) 2026, Md Omar Faruk and contributors
# For license information, please see license.txt

import frappe

from pwa_frappe.pwa_meta import get_pwa_meta


def boot_session(bootinfo):
	"""Pass manifest settings to the desk so it skips an extra request on load."""
	meta = get_pwa_meta()
	bootinfo.pwa_frappe = {
		"configure_desk": meta["configure_desk"],
		"name": meta["name"],
		"icon": meta["icon"],
	}
