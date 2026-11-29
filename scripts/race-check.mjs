// Fires many booking requests for the same slot at once and checks that exactly one wins.
// Usage: node scripts/race-check.mjs https://<app>.vercel.app/api [parallel=25]
const base = process.argv[2]?.replace(/\/$/, '');
const parallel = Number(process.argv[3] || 25);
if (!base) {
    console.error('Usage: node scripts/race-check.mjs <baseUrl> [parallel]');
    process.exit(1);
}

const json = (res) => res.json().catch(() => ({}));

const login = await fetch(`${base}/auth/demo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'user' }),
});
const { data: { token } } = await json(login);
const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

const list = await json(await fetch(`${base}/resources?limit=1`, { headers }));
const resourceId = list.data[0]._id;

// A slot 3 days ahead at 10:00 UTC (on a 30-minute boundary).
const start = new Date();
start.setUTCDate(start.getUTCDate() + 3);
start.setUTCHours(10, 0, 0, 0);
const end = new Date(start.getTime() + 60 * 60 * 1000);
const body = JSON.stringify({ resourceId, start: start.toISOString(), end: end.toISOString() });

const results = await Promise.all(
    Array.from({ length: parallel }, () =>
        fetch(`${base}/bookings`, { method: 'POST', headers, body }).then(async (res) => ({
            status: res.status,
            body: await json(res),
        }))
    )
);

const created = results.filter((r) => r.status === 201);
const conflicts = results.filter((r) => r.status === 409);
const other = results.filter((r) => r.status !== 201 && r.status !== 409);
console.log(
    `parallel=${parallel} created=${created.length} conflicts=${conflicts.length} other=${other.map((o) => o.status).join(',') || 'none'
    }`
);

// Clean up whatever was created.
for (const c of created) {
    await fetch(`${base}/bookings/${c.body.data._id}`, { method: 'DELETE', headers });
}
console.log(
    created.length === 1 && conflicts.length === parallel - 1
        ? 'PASS: exactly one winner'
        : 'CHECK: unexpected result'
);