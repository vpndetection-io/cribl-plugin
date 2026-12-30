#!/bin/bash
# Writes the Pack's example databases to data/lookups/ with the mmdb command-line tool
# (https://github.com/internetdata/mmdb), and the events that use them to data/samples/ with Node.js:
#   bash scripts/examples.sh
# Every address is one kept for documentation (RFC 5737, RFC 3849), so nothing in them matches a real visitor.
set -euo pipefail
cd "$(dirname "$0")/../data/lookups"

build() {
    mmdb import --no-network /dev/stdin "$1.mmdb" --csv > /dev/null
    mv "$1.mmdb" "$1_example.mmdb"
    echo "$1_example.mmdb"
}

# An iPhone's relay is on a hosting network too, as many real ones are.
build relay_ip_v1 <<'CSV'
network,provider,confidence,last_seen
192.0.2.128/28,apple_private_relay,high,2026-12-30
CSV
build tor_ip_v1 <<'CSV'
network,confidence,last_seen
198.51.100.66/32,high,2026-12-30
CSV
build vpn_ip_v1 <<'CSV'
network,provider,confidence,last_seen
198.51.100.10/32,example_vpn,high,2026-12-30
198.51.100.11/32,,low,2026-12-30
2001:db8:1::/48,example_vpn,high,2026-12-30
CSV
build mobproxy_ip_7d_v1 <<'CSV'
network,provider,first_seen,last_seen,hits,hits_days_pct,providers_num
203.0.113.60/32,example_proxies,2026-12-27,2026-12-30,2,28,1
203.0.113.61/32,example_proxies,2026-12-27,2026-12-30,3,28,1
CSV
build resproxy_ip_1d_v1 <<'CSV'
network,provider,first_seen,last_seen,hits,hits_days_pct,providers_num
203.0.113.50/32,example_proxies,2026-12-30,2026-12-30,4,100,1
203.0.113.61/32,example_proxies,2026-12-30,2026-12-30,1,100,1
CSV
build ispproxy_ip_v1 <<'CSV'
network,provider,first_seen,last_seen,confidence
203.0.113.70/32,example_proxies,2026-12-27,2026-12-30,high
CSV
build pubproxy_ip_7d_v1 <<'CSV'
network,exit,entry,protocols,num_ports,num_proxies,country,last_seen,last_usable
198.51.100.80/32,true,true,"http,https",1,1,DE,2026-12-30,2026-12-30
198.51.100.81/32,false,true,http,1,1,DE,2026-12-30,2026-12-30
CSV
build dcproxy_ip_7d_v1 <<'CSV'
network,provider,first_seen,last_seen,hits,hits_days_pct,providers_num
198.51.100.20/32,example_proxies,2026-12-27,2026-12-30,9,57,1
CSV
build hosting_ip_v1 <<'CSV'
network,provider,confidence,last_seen
198.51.100.0/24,example_hosting,high,2026-12-30
192.0.2.128/28,example_hosting,high,2026-12-30
CSV
build bot_ip_v1 <<'CSV'
network,provider,agents,categories,identity,verified_by,confidence,first_seen,last_seen
192.0.2.66/32,example_search,Examplebot,search_engine,verified,example.com,high,2026-12-01,2026-12-30
198.51.100.30/32,example_search,Examplebot,search_engine,spoofed,,high,2026-12-29,2026-12-30
CSV
build cdn_ip_v1 <<'CSV'
network,provider,confidence,last_seen
203.0.113.128/28,example_cdn,high,2026-12-30
CSV
node ../../scripts/samples.js
