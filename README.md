# [<img src="https://s3.vpndetection.io/vpndetection-public/brand/mark.svg" alt="VPNDetection" height="28"/>](https://vpndetection.io/?utm_source=readme&utm_medium=referral&utm_campaign=cribl-plugin) VPNDetection for Cribl Stream

[![release](https://img.shields.io/github/v/release/vpndetection-io/cribl-plugin)](CHANGELOG.md)
[![license](https://img.shields.io/github/license/vpndetection-io/cribl-plugin)](LICENSE)

## About This Pack

See whether an address in your logs is a VPN, Tor, a proxy or a privacy relay before the event reaches your SIEM, in [Cribl Stream](https://cribl.io/stream/).

Say somebody signs in to a school's grade book as a teacher and changes forty marks. The log has the teacher's name and an address, and Cribl passes the event on with one thing more:

```json
{
  "user": "m.okafor",
  "action": "marks.update",
  "src_ip": "109.70.100.1",
  "src_ip_tor": true
}
```

That address is a Tor node. The Pack says it of the source and the destination of each event, and also marks servers, bots and CDNs. The answers come from [VPNDetection](https://vpndetection.io/?utm_source=readme&utm_medium=referral&utm_campaign=cribl-plugin)'s databases, which Cribl's own GeoIP Function reads on your Workers, so no event waits for a request and no address is sent to anybody.

It works on whatever logs an IP address: firewalls, web servers, sign-in logs, AWS CloudTrail, Zeek.

## Deployment

### Put it on a Route

Get the `.crbl` file from the [latest release](https://github.com/vpndetection-io/cribl-plugin/releases/latest) and import it under **Packs**. Then choose `cc-stream-vpndetection-ip-enrichment` as the Pipeline of a Route.

The Pack finds the two addresses by the names that common log formats give them. The first name that has something in it counts:

| Address | Fields, in order |
| --- | --- |
| Source | `src_ip`, `srcip`, `source_ip`, `sourceIPAddress`, `SourceIp`, `clientip`, `client_ip`, `c_ip`, `remote_addr`, `source.ip`, `src_endpoint.ip`, `id.orig_h`, `src` |
| Destination | `dest_ip`, `dstip`, `destination_ip`, `DestinationIp`, `destination.ip`, `dst_endpoint.ip`, `id.resp_h`, `dst`, `dest` |

If your logs use another name, add it to the Pipeline's first Eval Function. If the address is still somewhere in `_raw`, put a Parser in front of the Pack.

Now open the Pack's sample file in the preview. It shows every field, though only for addresses that are kept for documentation, because the Pack comes with tiny example databases. Real visitors get no answer until the next step is done.

### Load the databases

The Pack holds a script, `default/updates/update.js`, that fetches each database's newest build and hands it to your Workers while they keep running. It needs two keys and Cribl Stream 4.21 or later:

- **Ours**: make a key in [the console](https://app.vpndetection.io/api/keys?utm_source=readme&utm_medium=referral&utm_campaign=cribl-plugin) and turn on **Download databases** in its permissions. A free key, with no card, downloads Tor IP and Relay IP. The other nine, VPN IP among them, take [a license](https://vpndetection.io/contact?purpose=licensing&utm_source=readme&utm_medium=referral&utm_campaign=cribl-plugin), and the script passes over any you have none for.
- **Cribl's**: a user who may edit and deploy the Worker Group. On Cribl.Cloud that is an API Credential, whose Client ID is the username and whose Client Secret is the password.

**On Workers of your own**, Cribl can run the script itself:

1. Under **Worker Group Settings** > **Security** > **Secrets**, add a **Text** secret named `vpndetection_api_key` with our key, and a **Username with password** secret named `vpndetection_updates` with Cribl's.
2. Add a **Script** Collector, choose **Manage as JSON** and paste this. Put your Leader's address in `CRIBL_URL`, as the Workers reach it, and your Worker Group's name in `CRIBL_GROUP`:

```json
{
  "id": "vpndetection_databases",
  "type": "collection",
  "ttl": "4h",
  "schedule": {
    "enabled": true,
    "cronSchedule": "17 15 * * *",
    "maxConcurrentRuns": 1,
    "skippable": true,
    "run": { "mode": "run", "logLevel": "info" }
  },
  "collector": {
    "type": "script",
    "conf": {
      "shell": "/bin/bash",
      "discoverScript": "echo databases",
      "collectScript": "\"$(readlink /proc/$PPID/exe)\" node \"$CRIBL_HOME/default/cc-stream-vpndetection-ip-enrichment/updates/update.js\"",
      "envVars": [
        { "name": "VPNDETECTION_API_KEY", "value": "C.Secret('vpndetection_api_key', 'text').value" },
        { "name": "CRIBL_URL", "value": "'https://cribl.example.com:9000'" },
        { "name": "CRIBL_USERNAME", "value": "C.Secret('vpndetection_updates', 'credentials').username" },
        { "name": "CRIBL_PASSWORD", "value": "C.Secret('vpndetection_updates', 'credentials').password" },
        { "name": "CRIBL_GROUP", "value": "'default'" }
      ]
    }
  },
  "input": {
    "type": "collection",
    "sendToRoutes": false,
    "pipeline": "passthru",
    "output": "devnull"
  }
}
```

3. Commit and deploy, then press **Run** next to the Collector and choose **Full Run**. After that it runs once a day by itself.

**On Cribl.Cloud's Workers**, which run no scripts, start the same file once a day on any machine with Node.js 20 or later:

```bash
export VPNDETECTION_API_KEY CRIBL_USERNAME CRIBL_PASSWORD
export CRIBL_URL=https://main-example.cribl.cloud CRIBL_GROUP=default
node update.js
```

With a free key, the script's last lines name the two databases it loaded:

```text
{"time":"2026-12-30T15:17:21.090Z","database":"relay_ip_v1","build":"2026-12-30","result":"updated"}
{"time":"2026-12-30T15:17:21.090Z","database":"tor_ip_v1","build":"2026-12-30","result":"updated"}
```

It deploys nothing of your colleagues'. While the Worker Group has commits that nobody has deployed, or the Pack has changes that nobody has committed, it stops and says so. When a license ends, the old build would go on answering, so from that day the job fails until you turn that database's Function off.

## Leave relays out of your alerts

The Pack refuses nobody. It records what an address was, and what that is worth depends on the event: Tor at forty changed marks is worth a call to the teacher, and Tor on the page with the lunch menu isn't.

Read `src_ip_relay` first in anything you build on these fields. Most people on an iPhone with iCloud Private Relay come from an address that is on a hosting network too, and some from one that was a proxy, so an alert on those alone goes off for them. This filter doesn't:

```js
src_ip_tor || src_ip_vpn || (!src_ip_relay && (src_ip_hosting || src_ip_proxy))
```

It works as a rule in an **Output Router**, too. Make one the Route's Destination, and only these events go to the SIEM you pay for by the gigabyte while the rest go to cheap storage.

## When every visitor looks like a CDN

Then your logs keep the address of your own CDN, and nothing about the visitor. `src_ip_cdn` on every event is the usual sign, or no field at all where it's a load balancer of your own. [Have the server log the visitor](https://docs.vpndetection.io/get-started/visitor-address?utm_source=readme&utm_medium=referral&utm_campaign=cribl-plugin), and name that field in the first Eval Function.

A field that holds a list, as `X-Forwarded-For` does, is looked up by its first address, and that one is written by whoever sent the request. Don't let it clear anybody.

## Fields

The table gives the source fields. For the destination, replace `src_ip_` with `dest_ip_`.

| Field | What it says | Database |
| --- | --- | --- |
| `src_ip_relay`, `src_ip_relay_provider` | A privacy relay such as iCloud Private Relay, or a company gateway such as Zscaler, and which | Relay IP |
| `src_ip_tor` | A Tor node | Tor IP |
| `src_ip_vpn`, `src_ip_vpn_provider`, `src_ip_vpn_confidence` | A VPN, whose it is where that's known, and how sure we are: `high`, `medium` or `low` | VPN IP |
| `src_ip_proxy` | The kinds of proxy it is, with commas between: `mobile`, `residential`, `isp`, `public`, `datacenter` | Mobile, Residential, ISP, Public and Datacenter Proxy IP |
| `src_ip_hosting`, `src_ip_hosting_provider` | A server on a hosting network, and whose | Hosting IP |
| `src_ip_bot`, `src_ip_bot_provider`, `src_ip_bot_identity` | A crawler or another bot, and who runs it. Believe the name only when the identity is `verified` | Bot IP |
| `src_ip_cdn`, `src_ip_cdn_provider` | A CDN, and which | CDN IP |

**A flag is only ever `true`.** An event without `src_ip_vpn` came from an address that isn't in VPN IP, or you haven't loaded VPN IP, and the two look the same.

The Pack clears these fields on every event, even one without an address. If your log already uses one of those names, rename the field before it reaches the Pack. Turning off a GeoIP Function alone still clears the field.

To rename a Pack field, change its row in the Eval Function that writes it and its lines in all three Code Functions, at both ends of the enrichment Pipeline and at the start of `passthru`. Stick to letters, digits and underscores since the Code Functions can't clear nested fields.

To leave a field entirely to your log, turn off its Eval row and remove its lines from all three Code Functions.

An open proxy often takes connections on one address and sends them on from another. So `public` on a source means that traffic comes out there, and on a destination that the proxy listens there.

## What it takes

All eleven databases are about 320 MB, nearly all of it VPN IP and Residential Proxy IP, and every Worker Process holds the ones it reads in memory. The two free ones are 2 MB. On disk it's twice that, since the build before is kept until the next update.

While a Worker changes over to new files, events go through without these fields for some ten seconds. None is lost.

Before 4.21, Cribl sends lookup files to Workers through the Leader's Git repository, where every day's build would stay forever. There, put the files in `state/vpndetection` on the Leader's disk and each Worker's yourself, and give each GeoIP Function a full path, such as `/opt/cribl/state/vpndetection/tor_ip_v1.mmdb`. Restart the Workers after each new file, because they read one only as they start. A single instance has no Workers to send files to, and the script works there on older versions as well.

## Upgrades

Import the new version over the old one. Cribl asks before it overwrites the Pack, since the script has changed it. Agree, make your own changes to the Pipeline again, commit and deploy, and run the update once. **Until that has run, the Pack is back on its example databases** and says nothing about real visitors.

## Release Notes

### Version 1.0.4 - 2027-01-02

- When VPNDetection refuses a download, the log now has its own explanation where the script has none, such as what to do when your free downloads are paused

### Version 1.0.3 - 2027-01-01

- The Pack no longer adds empty `src_ip_*` and `dest_ip_*` fields when a lookup finds nothing or an event has no address. If you renamed a field, repeat the change in its Eval and all three Code Functions after you import this version.

### Version 1.0.2 - 2026-12-31

- A log can't mark its own address as a privacy relay anymore. Rename any fields you want to keep that share a name with the Pack's fields before you upgrade.

### Version 1.0.1 - 2026-12-31

- An address field filled with thousands of colons no longer holds up a Worker
- An update looks again for its own commit while the Leader doesn't answer, and leaves a colleague's commits alone whatever their message

### Version 1.0.0 - 2026-12-30

- Initial release

## Contributing to the Pack

If something is missing or wrong, write to support@vpndetection.io or open an [issue on GitHub](https://github.com/vpndetection-io/cribl-plugin/issues). Pull requests are welcome there too.

`bash scripts/e2e.sh` runs the Pack in Cribl Stream's own image, once by itself and once in a Leader with a Worker, against a stand-in for our API. `scripts/examples.sh` makes the example databases and the sample events.

## Other Libraries

There are official VPNDetection client libraries available for many languages including PHP, Python, Go, Java, Ruby, and many popular frameworks such as Django, Rails, and Laravel. See our GitHub at https://github.com/vpndetection-io for more.

## About VPNDetection

VPN Detection API: Accurate anonymity detection identifying VPNs, residential proxies, hosting servers, Tor nodes, CDNs, relays and more.

[<picture><source media="(prefers-color-scheme: dark)" srcset="https://s3.vpndetection.io/vpndetection-public/brand/logo-dark.svg"><img src="https://s3.vpndetection.io/vpndetection-public/brand/logo.svg" alt="VPNDetection" height="40"/></picture>](https://vpndetection.io/?utm_source=readme&utm_medium=referral&utm_campaign=cribl-plugin)

## License

This Pack is licensed under the [MIT License](LICENSE).
