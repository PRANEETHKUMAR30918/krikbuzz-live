# Security Policy

## Supported versions

Security fixes are applied to the current `main` branch. Older commits and branches are not guaranteed to receive fixes.

## Reporting a vulnerability

Please do **not** disclose suspected vulnerabilities in public issues, pull requests, discussions, screenshots, or chat messages.

Use GitHub's **Report a vulnerability** action on this repository to submit a private security advisory:

https://github.com/PRANEETHKUMAR30918/krikbuzz-live/security/advisories/new

If private vulnerability reporting is unavailable, contact the repository maintainer privately through a verified GitHub contact method. Do not include exploit details or secrets in a public channel.

When reporting, include (where safe):

- A concise description and the affected component or commit.
- Reproduction steps and the security impact.
- Any relevant logs or proof of concept with credentials, tokens, personal data, and production identifiers removed.
- A suggested mitigation, if known.

Please allow the maintainer reasonable time to investigate and prepare a fix before public disclosure. No response-time or remediation-time SLA is currently offered.

## Deployment security notes

- Never commit `.env`, API keys, JWT secrets, database files, access tokens, or real user data.
- Use unique production secrets and credentials; do not use the demo credentials documented for local development.
- Keep AI provider keys on the server. Never expose them through Vite/client environment variables.
- Deploy the current SQLite configuration as a single application instance with persistent storage. The included Redis Pub/Sub adapter does not make SQLite safe for multi-instance writes.
- Keep dependencies and the Node.js runtime updated, and review GitHub Actions results before deploying.
- Treat the demo match and seeded accounts as development data, not production identities or live match data.

## Security scope

The project includes authentication, role-protected simulator operations, HTTP/WebSocket APIs, chat moderation, optional external AI providers, and persistence. Reports involving authentication bypass, privilege escalation, injection, sensitive-data exposure, cross-user access, unsafe WebSocket handling, or secret leakage are especially relevant.

This policy does not authorize testing systems or accounts that you do not own or have explicit permission to assess. Avoid denial-of-service testing, destructive actions, persistence mechanisms, and access to other users' data.