# Security policy

## Supported version

Security fixes are applied to the latest version on the default branch. This is an early release; users should update to the newest available commit or store version.

## Reporting a vulnerability

Use GitHub's **Report a vulnerability** option on the repository's Security page when private vulnerability reporting is available. Include the affected version, impact, reproduction steps, and a minimal proof of concept.

If private reporting is not available, open a public issue only for non-sensitive security hardening. Do not include credentials, Microsoft Teams content, personal data, device identifiers, private IP addresses, or an unpatched exploit in a public issue.

## Deployment guidance

- Enter only a trusted local BUSY Bar address in Settings.
- Do not put usernames, passwords, tokens, or other credentials in the device URL; the extension rejects credential-bearing URLs.
- A BUSY Bar reached over plain HTTP is not encrypted. Keep it on a trusted USB or local network connection.
- Install released packages only from this repository or an official browser-store listing linked from this repository.
