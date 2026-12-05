# Using SAKI on your phone

Your phone gets the full dashboard: chat, voice (her voice plays on the phone),
camera, memory, and PC control (closing apps and power actions still ask Yes/No).
It works at home and on mobile data.

## How it stays private

- **Tailscale** (free) makes a private, encrypted network of just *your* devices.
  SAKI gets the address `https://<your-pc>.<your-tailnet>.ts.net`. Only devices
  signed in to your Tailscale account can open it. Nothing is opened to the internet,
  and no router or firewall changes are needed.
- **Pairing:** even on your own network, a new phone must type a 6-digit code shown
  on the PC once. It then gets its own secret key. You can remove a phone any time
  (Devices panel), and it is cut off immediately.
- SAKI's backend still only listens on this PC. Phones come in through a separate
  "phone door" (port 8100) that accepts nothing without a paired device's key.
  Your PC's own browser (`http://localhost:5173`) works as before, without a code.

## One-time setup (about 10 minutes)

1. **On the PC:** install Tailscale from <https://tailscale.com/download/windows> and
   sign in (Google, Microsoft or GitHub account).
2. **On the phone:** install the Tailscale app (Play Store / App Store) and sign in
   with the **same** account. Turn it on.
3. **Turn on HTTPS for your Tailscale network:** open
   <https://login.tailscale.com/admin/dns>, make sure **MagicDNS** is on, and click
   **Enable HTTPS** (Tailscale may also ask for this in step 4). Phones only allow
   the microphone and camera on https pages.
4. **On the PC:** double-click `setup_phone_access.bat` in the SAKI folder. If it
   shows a link to enable Serve or HTTPS, open it, click Enable, then run it again.
   At the end it prints your address, e.g. `https://my-pc.tail1234.ts.net`.
5. Start SAKI as usual (`start_saki.bat`). It now also prints "On your phone: ..." with
   two addresses: the `https://...ts.net` one and `http://100.x.y.z:8080`.

## If the https address doesn't open (DNS problems)

Some phones or Wi-Fi routers refuse to look up `...ts.net` names (`DNS_PROBE_FINISHED_NXDOMAIN`,
"This site can't be reached"). Use the **IP address** instead: `http://100.x.y.z:8080`
(the launcher prints yours; on the PC, `tailscale ip -4` shows it). It needs no DNS and is
still only reachable from your own Tailscale devices, encrypted by Tailscale.

That page is plain `http`, and phone browsers only allow the **microphone and camera on
secure pages**. Chat, memory and PC control work as is; for voice and camera, once:

1. In Chrome on the phone open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`
2. Enter `http://100.x.y.z:8080` (your address), set it to **Enabled**, tap **Relaunch**.

The first load takes a while (her 3D model is 13.5 MB); after that the phone caches it.
Through this address the phone doesn't update by itself after SAKI changes: reload the page.

## Pairing a phone

1. On the PC: SAKI → **Devices** → **Pair a phone**. A 6-digit code appears
   (valid 5 minutes, 5 tries).
2. On the phone (Tailscale on): open the https address. Type the code, give the
   phone a name, tap **Pair**.
3. Done. Next time the phone just connects. Tip: in the phone browser's menu,
   choose **Add to Home screen** to open SAKI like an app.

To remove a phone: PC → Devices → Remove. To stop phone access completely, run
`tailscale serve reset` on the PC (or just quit Tailscale).

## Good to know

- The PC must be on, with SAKI running (`start_saki.bat`), and Tailscale on.
- PC actions happen on the **PC** ("close this tab" closes the tab on the PC).
- The camera on the phone uses the phone's front camera.
- Each phone has its own conversation; long-term memories are shared.

## Troubleshooting

| Problem | Fix |
|---|---|
| Phone can't open the address | Tailscale on? Same account on both? PC awake, Tailscale on, SAKI running? |
| `DNS_PROBE_FINISHED_NXDOMAIN` | The phone's DNS refuses the ts.net name: use `http://100.x.y.z:8080` (section above). |
| No websites open at all while Tailscale is on | In the Tailscale app turn off "Use Tailscale DNS settings"; set Android Private DNS to Off/Automatic or `dns.google`; Exit node: None. |
| White screen, or SAKI herself missing | Wait a minute on the first load (13.5 MB model), then reload. |
| "Serve is not enabled" / certificate error | Enable HTTPS (step 3), run `setup_phone_access.bat` again. |
| Page opens but says "Waiting for the backend" | SAKI's backend window isn't running, or `tailscale serve status` doesn't list `/ws -> http://127.0.0.1:8100`. Run `setup_phone_access.bat` again. |
| "Blocked request. This host is not allowed" | Restart the dashboard (close "SAKI Frontend", run `start_saki.bat`). |
| "Wrong or expired code" | Make a new code on the PC; after 5 wrong tries a code stops working. |
| The phone has to pair again every time | Private/incognito tabs forget the device key; use a normal tab. |
