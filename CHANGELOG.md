# Changelog

What each release changed for you, newest first. Each line is a commit's summary, linked to its full description and diff.

## 1.0.2 - 2026-12-31

### Fixes

- Use only database answers for the Pack's fields ([`4b7d2d3`](https://github.com/vpndetection-io/cribl-plugin/commit/4b7d2d30e0813cca471c84635312d2ea5038a44d))

## 1.0.1 - 2026-12-31

### Fixes

- An address field filled with thousands of colons no longer holds up a Worker. A field filled from `X-Forwarded-For` let anybody send one ([`fe2b6cd`](https://github.com/vpndetection-io/cribl-plugin/commit/fe2b6cde8a82dfc516a58fb49442479a1ad4596d))
- An update asks again whether its commit landed while the Leader doesn't answer. It used to put the old Pipeline back on top, and every later update stopped there ([`fe2b6cd`](https://github.com/vpndetection-io/cribl-plugin/commit/fe2b6cde8a82dfc516a58fb49442479a1ad4596d))
- An update no longer deploys a colleague's commit whose message begins with "VPNDetection: " ([`fe2b6cd`](https://github.com/vpndetection-io/cribl-plugin/commit/fe2b6cde8a82dfc516a58fb49442479a1ad4596d))

## 1.0.0 - 2026-12-30

### Features

- Mark in Cribl Stream which addresses in your events are a VPN, Tor, a proxy, a privacy relay, a server, a bot or a CDN ([`88d2335`](https://github.com/vpndetection-io/cribl-plugin/commit/88d23354dfd551242746a29da21ce32315dcdedf))
