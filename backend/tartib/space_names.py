"""Canonical space-name rules shared by creation, seeding, and classification."""

import re

NAME_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,23}$")
RESERVED_NAMES = frozenset({"inbox"})


def valid_space_name(name: str) -> bool:
    return bool(NAME_RE.fullmatch(name)) and name not in RESERVED_NAMES
