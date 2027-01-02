// The Pack in a single instance: its sample events field by field, then its databases updated. scripts/e2e.sh runs it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { databaseApi, install, pack, pipeline, signedIn, sleep, update } from './stand-in.mjs';

const cribl = await signedIn('single');
await install(cribl);

async function preview(what) {
    const { items } = await cribl('POST', `/p/${pack}/preview`, {
        mode: 'pipe',
        pipelineId: pipeline,
        level: 3,
        ...what,
    });
    return items.map((event) =>
        Object.fromEntries(Object.entries(event).filter(([name]) => /^(src|dest)_ip_/.test(name))),
    );
}

const sample = await preview({ sampleId: 'vpndetection' });
assert.equal(sample.length, 120);
assert.deepEqual(sample[2], {
    src_ip_vpn: true,
    src_ip_vpn_provider: 'example_vpn',
    src_ip_vpn_confidence: 'high',
    src_ip_hosting: true,
    src_ip_hosting_provider: 'example_hosting',
});
// Every field the Pipeline can write shows on some sample event, whichever format named the address.
const written = new Set(sample.flatMap((event) => Object.keys(event)));
const { conf } = (await cribl('GET', `/p/${pack}/pipelines/${pipeline}`)).items[0];
const fields = conf.functions
    .flatMap((fn) => (fn.conf.add || []).map((row) => row.name))
    .filter((name) => !name.startsWith('__'));
assert.deepEqual(
    fields.filter((name) => name.startsWith('src_') && !written.has(name)),
    [],
);

const one = async (event) => (await preview({ events: [{ _raw: 'x', ...event }] }))[0];
assert.equal((await one({ src_ip: '198.51.100.66' })).src_ip_tor, true);
// Two in three of iCloud Private Relay's addresses are on a hosting network as well, and the event says both.
assert.deepEqual(await one({ src_ip: '192.0.2.130' }), {
    src_ip_relay: true,
    src_ip_relay_provider: 'apple_private_relay',
    src_ip_hosting: true,
    src_ip_hosting_provider: 'example_hosting',
});
assert.equal((await one({ src_ip: '203.0.113.50' })).src_ip_proxy, 'residential');
assert.equal((await one({ src_ip: '203.0.113.61' })).src_ip_proxy, 'mobile,residential');
// A proxy that only takes connections in is one where events go, and not one they come from.
assert.equal((await one({ src_ip: '198.51.100.81' })).src_ip_proxy, undefined);
assert.equal((await one({ dest_ip: '198.51.100.81' })).dest_ip_proxy, 'public');
// A VPN nobody can name yet, and a bot that lies about whose it is.
const unnamed = await one({ src_ip: '198.51.100.11' });
assert.deepEqual(
    [unnamed.src_ip_vpn, unnamed.src_ip_vpn_provider, unnamed.src_ip_vpn_confidence],
    [true, undefined, 'low'],
);
assert.equal((await one({ src_ip: '198.51.100.30' })).src_ip_bot_identity, 'spoofed');
for (const src_ip of ['[2001:db8:1::7]:443', '2001:db8:1::a:b/128']) {
    assert.equal((await one({ src_ip })).src_ip_vpn, true, src_ip);
}
assert.deepEqual(await one({ src_ip: '2001:db8:1::7' }), {
    src_ip_vpn: true,
    src_ip_vpn_provider: 'example_vpn',
    src_ip_vpn_confidence: 'high',
});
for (const event of [
    { src_ip: '10.0.0.1', dest_ip: '192.168.1.1' },
    { src_ip: 'not an address' },
    { src_ip: '' },
    { src_ip: 'fd00::1' },
    { src_ip: '::ffff:10.0.0.1' },
    // A GeoIP function drops an event whose address isn't text, so none may reach one.
    { src_ip: 12 },
    { src_ip: `${':'.repeat(30_000)}x` },
    { src_ip: { v4: '198.51.100.66' } },
    { src_ip: 'aa:bb:cc:dd:ee:ff' },
    // Nor is one cut down to another address, which would get that one's answer.
    { src_ip: '2001:db8:1::a:b;x' },
    { src_ip: '198.51.100.0/24' },
    {},
]) {
    assert.deepEqual(await one(event), {}, JSON.stringify(event));
}
// A field name another way of logging uses, nested or not, finds its address too.
for (const event of [
    { srcip: '198.51.100.66' },
    { source: { ip: '198.51.100.66' } },
    { 'id.orig_h': '198.51.100.66' },
    { src: '198.51.100.66' },
    // As a server that listens on IPv6 writes an IPv4 visitor.
    { src_ip: '::ffff:198.51.100.66' },
    { src_ip: ['198.51.100.66', '10.0.0.1'] },
    { src_ip: '198.51.100.66, 10.0.0.1' },
    { src_ip: '198.51.100.66:51514' },
    { src_ip: '198.51.100.66/32' },
]) {
    assert.equal((await one(event)).src_ip_tor, true, JSON.stringify(event));
}
// Only the databases can set these fields, even if a parser already filled them on both sides.
const incoming = Object.fromEntries(fields.map((name) => [name, 'old']));
assert.deepEqual(await one({ ...incoming, src_ip: '198.51.100.1', dest_ip: '203.0.113.50', src_ip_note: 'keep' }), {
    src_ip_hosting: true,
    src_ip_hosting_provider: 'example_hosting',
    dest_ip_proxy: 'residential',
    src_ip_note: 'keep',
});
assert.deepEqual(await one({ ...incoming, src_ip: '10.0.0.1', dest_ip: 'invalid' }), {});
assert.deepEqual(await preview({ pipelineId: 'passthru', events: [{ _raw: 'x', ...incoming, dest_ip_note: 'keep' }] }), [
    { dest_ip_note: 'keep' },
]);
assert.equal((await one({ src_ip: '198.51.100.10', src_ip_vpn: false })).src_ip_vpn, true);

const api = databaseApi(8080);
const env = { CRIBL_URL: 'http://single:9000', VPNDETECTION_URL: 'http://test-single:8080' };
// A lookup of the Pack's owner, whose name is shaped like one of ours, and which no update may touch.
const theirs = 'asn_v1_20260101.mmdb';
const { filename } = await cribl(
    'PUT',
    `/p/${pack}/system/lookups?filename=${theirs}`,
    readFileSync('/pack/data/lookups/tor_ip_v1_example.mmdb'),
);
await cribl('POST', `/p/${pack}/system/lookups`, { id: theirs, fileInfo: { filename } });
const first = await update(env);
assert.equal(first.code, 0, JSON.stringify(first.lines));
assert.equal(first.lines.filter((line) => line.result === 'updated').length, 10);
assert.deepEqual(
    first.lines.filter((line) => line.result !== 'updated').map((line) => [line.database, line.result]),
    [['resproxy_ip_1d_v1', 'not licensed']],
);
assert.match([...api.agents].join(), /^vpndetection-cribl\/\d+\.\d+\.\d+$/);
assert.equal((await update(env)).lines.filter((line) => line.result === 'current').length, 10);
assert.equal(api.downloads.length, 10);
assert.equal((await one({ src_ip: '198.51.100.66' })).src_ip_tor, true);

// The next build's Tor IP knows other addresses, and the build before last is gone.
Object.assign(api, { updated: '2026-12-24', swapped: true });
await update(env);
await sleep(1000);
assert.deepEqual(
    [(await one({ src_ip: '198.51.100.66' })).src_ip_tor, (await one({ src_ip: '198.51.100.10' })).src_ip_tor],
    [undefined, true],
);
Object.assign(api, { updated: '2026-12-25' });
await update(env);
const files = (await cribl('GET', `/p/${pack}/system/lookups`)).items
    .map((lookup) => lookup.id)
    .filter((id) => id.startsWith('tor_ip') || id === theirs);
assert.deepEqual(files.sort(), [theirs, 'tor_ip_v1_20261224.mmdb', 'tor_ip_v1_20261225.mmdb', 'tor_ip_v1_example.mmdb']);

// An upgrade over a Pack that updates have changed puts the examples back, and one more update the databases.
await install(cribl);
assert.equal((await one({ src_ip: '198.51.100.66' })).src_ip_tor, true);
assert.equal((await update(env)).lines.filter((line) => line.result === 'updated').length, 10);
assert.equal((await one({ src_ip: '198.51.100.66' })).src_ip_tor, undefined);

// A file kept on the Worker's own disk, by its full path, which the updater leaves alone.
const {
    items: [byPath],
} = await cribl('GET', `/p/${pack}/pipelines/${pipeline}`);
byPath.conf.functions.find((fn) => /^tor_ip/.test(fn.conf.file)).conf.file =
    '/volume/state/vpndetection/tor_ip_v1.mmdb';
await cribl('PATCH', `/p/${pack}/pipelines/${pipeline}`, byPath);
assert.equal((await one({ src_ip: '198.51.100.66' })).src_ip_tor, true);
assert.equal(
    (await update(env)).lines.some((line) => line.database === 'tor_ip_v1'),
    false,
);

// A license that ended fails the run, since its last build goes on answering.
Object.assign(api, { updated: '2026-12-27', expired: ['vpn_ip_v1'], paused: ['relay_ip_v1'] });
const ended = await update(env);
const expired = ended.lines.find((line) => line.database === 'vpn_ip_v1');
assert.deepEqual(
    [
        ended.code,
        expired.result,
        expired.reason.includes('its license has ended, and vpn_ip_v1_20261225.mmdb is still in use'),
    ],
    [1, 'failed', true],
);
// A refusal that the updater has no words of its own for is told in the answer's.
const paused = ended.lines.find((line) => line.database === 'relay_ip_v1');
assert.match(paused.reason, /VPNDetection says: Your organization's free downloads are paused/);
assert.equal(ended.lines.filter((line) => line.result === 'updated').length, 7);

// A wrong key changes nothing and says so.
Object.assign(api, { updated: '2026-12-26' });
const refused = await update({ ...env, VPNDETECTION_API_KEY: 'wrong' });
assert.deepEqual([refused.code, refused.lines[0].reason.includes('does not accept the key')], [1, true]);
// The names are read inside the Pipeline, before the preview serializes the event and drops the empty ones: a field
// set to undefined still shows in a schema check. A miss and an event with no address may gain none of ours.
const untouched = [
    { _raw: 'miss', src_ip: '8.8.8.8', dest_ip: '9.9.9.9' },
    { _raw: 'no address' },
    { _raw: 'miss with old answers', ...incoming, src_ip: '8.8.8.8', dest_ip: '9.9.9.9' },
    { _raw: 'no address, old answers', ...incoming },
];
for (const pipelineId of [pipeline, 'passthru']) {
    const path = `/p/${pack}/pipelines/${pipelineId}`;
    const {
        items: [pipe],
    } = await cribl('GET', path);
    pipe.conf.functions.push({
        id: 'eval',
        filter: 'true',
        disabled: false,
        conf: { add: [{ name: 'src_ip_keys', value: 'Object.keys(__e)' }] },
    });
    await cribl('PATCH', path, pipe);
    // The default route takes no event with an address, so passthru is asked about those without one.
    const events = untouched.filter((event) => pipelineId === pipeline || !event.src_ip);
    const rows = await preview({ pipelineId: pipelineId, events: events });
    assert.equal(rows.length, events.length, `${pipelineId} must return every event`);
    for (const [i, row] of rows.entries()) {
        const added = row.src_ip_keys.filter((key) => fields.includes(key));
        assert.deepEqual(added, [], `${pipelineId}, ${events[i]._raw}`);
    }
}
// Only the names the Pack writes are deleted.
const kept = await preview({ pipelineId: 'passthru', events: [{ _raw: 'x', src_ip_note: 'keep', dest_ip_note: 'keep' }] });
assert.deepEqual([kept[0].src_ip_note, kept[0].dest_ip_note], ['keep', 'keep']);
console.log('ok: in a single instance, the sample events show every field and the databases are replaced');
process.exit(0);
