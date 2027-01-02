# Reporting a vulnerability

For the latest HoverLearn build, use **Security → Report a vulnerability** on the GitHub repository if available. Otherwise contact the maintainer through an existing private channel. Do not post vulnerabilities or keys in public issues.

Include the version, host OS, trust state, Copilot access state, impact and a synthetic reproduction. Omit source files, prompts, actual secrets and private endpoint addresses. For a suspected disclosure, disable automatic hovers, run **Forget Authorization** and review VS Code model permissions. Revoke any exposed secrets at their issuer. Clearing HoverLearn's local cache cannot recall transmitted requests.

See [privacy and data flow](PRIVACY.md) and [release review](RELEASE-CHECKS.md).

## If private reporting is unavailable

If you cannot reach the maintainer privately, open a neutral issue titled “Private contact requested” with no details about the finding. Wait for a confidential channel before sharing a reproduction. Never attach an unsanitized diagnostic export.

Identify the affected release tag or source commit. The public preview and `main` can share a version number while their behavior differs. Older VSIX builds have no guaranteed backports. Maintainers should reproduce reports with synthetic fixtures, coordinate disclosure with the reporter and add regression tests before describing a fix publicly.
