// GET /api/channel -> current booking-channel state for the pages.
// Read-only, no secrets. Fails open (open:true) so a DB hiccup never blocks the site.
const { connect, readState } = require("./_lib/channel");

module.exports = async (req, res) => {
  res.setHeader("cache-control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "method" });

  const client = connect();
  if (!client) return res.status(200).json({ ok: true, configured: false, open: true, message: "" });

  try {
    await client.connect();
    const state = await readState(client);
    if (!state) return res.status(200).json({ ok: true, configured: false, open: true, message: "" });
    return res.status(200).json({ ok: true, configured: true, ...state });
  } catch (e) {
    return res.status(200).json({ ok: true, configured: false, open: true, message: "" });
  } finally {
    client.end().catch(() => {});
  }
};
