"""Per-user naming shared by every surface that reports a participant's app name."""

import re
from typing import Optional

# Databricks app names are capped at 30 characters; the accelerator prompt cuts at 26
# (`cut -c1-26 | sed 's/-$//'`) to leave room for a suffix.
APP_NAME_MAX = 26
APP_NAME_STORED_MAX = 30


def user_part(created_by: Optional[str], sep: str) -> str:
    """``first<sep>lastinitial`` from the email local part; ``first`` without a last name;
    ``user`` when there is no email."""
    if not created_by or '@' not in created_by:
        return "user"
    parts = created_by.split('@')[0].split('.')
    first = parts[0].lower()
    last_init = parts[1][0].lower() if len(parts) > 1 and parts[1] else ''
    return f"{first}{sep}{last_init}" if last_init else first


def derive_user_app_name(created_by: Optional[str], use_case_name: Optional[str]) -> str:
    """``<user-part>-<use-case slug>`` (``vibe-coding`` without a use case), lowercase
    alphanumerics and hyphens, cut to 26 characters with no trailing hyphen."""
    slug = re.sub(r'[^a-z0-9]+', '-', (use_case_name or '').strip().lower()).strip('-') or 'vibe-coding'
    name = f"{user_part(created_by, '-')}-{slug}"
    name = re.sub(r'[^a-z0-9]+', '-', name.lower())
    return name[:APP_NAME_MAX].rstrip('-')
