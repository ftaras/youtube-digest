# Google sign-in proves identity; our own Allowlist decides access

Users sign in with Google, but whether they may enter is decided by the app's own Allowlist, which the Admin manages on an Admin page. We wanted access limited to members of a Google Group, but no API can read the membership of a consumer (@googlegroups.com) group, and the only gate that understands Groups (Identity-Aware Proxy) would tie hosting to Google Cloud.

The Google consent screen stays in Testing, so Google itself also limits who can sign in: only its test users (at most 100). Publishing would need a public home page and privacy policy on a domain we have verified as ours, and the Website lives on a shared `run.app` address. So every email the Admin adds to the Allowlist must also be added as a test user under Google Auth Platform → Audience; otherwise Google blocks that person before our Allowlist check runs. Testing's 7-day refresh-token limit doesn't apply: sign-in asks only for name and email, and the session is our own cookie. If the Website gets its own domain, publish the consent screen and drop this step.

## Considered Options

- **Google Group behind Identity-Aware Proxy on Cloud Run**: no sign-in code in the app, but it only works on Google Cloud, and a consumer group as the allowed principal in a project without an organization was untested.
- **Checking Group membership from the app**: the Directory and Cloud Identity Groups APIs only cover Workspace or Cloud Identity groups, and Cloud Identity needs a domain we don't own.
