# Security policy

## Reporting a vulnerability

Report a vulnerability in any `@pollar/*` package by email to **security@pollar.xyz**. Do not open a public
issue or pull request for it.

Include what you can of:

- the package and version (`@pollar/core@0.12.1`, for example), and the platform (browser, React Native, Node);
- what an attacker can do, and what they need to do it (a script in the page, a stolen session, a modified server
  answer);
- the steps or a small script that reproduces it.

Never send a real secret, a wallet key or another person's data: a description is enough.

We acknowledge a report within three working days, and say within ten whether we confirmed it and how we plan to
fix it. We ask for time to release the fix before any public detail, and we credit the reporter in the release
notes unless they prefer otherwise.

## Supported versions

Fixes go into the latest release line published on npm under the `latest` tag. An older line gets a fix only when
upgrading is not possible for a reason on our side.

## Scope

This policy covers the code in this repository, as published to npm. A problem in the Pollar API, the dashboard or
another Pollar service is reported to the same address.
