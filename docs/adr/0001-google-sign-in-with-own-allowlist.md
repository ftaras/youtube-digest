# Google sign-in proves identity; our own Allowlist decides access

Users sign in with Google, but whether they may enter is decided by the app's own Allowlist, which the Admin manages on an Admin page. We wanted access limited to members of a Google Group, but no API can read the membership of a consumer (@googlegroups.com) group, and the only gate that understands Groups (Identity-Aware Proxy) would tie hosting to Google Cloud.

## Considered Options

- **Google Group behind Identity-Aware Proxy on Cloud Run**: no sign-in code in the app, but it only works on Google Cloud, and a consumer group as the allowed principal in a project without an organization was untested.
- **Checking Group membership from the app**: the Directory and Cloud Identity Groups APIs only cover Workspace or Cloud Identity groups, and Cloud Identity needs a domain we don't own.
