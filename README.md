# AeroDrop — Direct P2P File & Video Transfer

AeroDrop is a zero-cloud, peer-to-peer file and video transfer web app for the browser. Open it on a laptop, scan the QR code with an Android phone (or enter the 4-digit room code), and files stream directly between the two devices over WebRTC. File bytes never go to a server or cloud storage, so transfers run at local Wi-Fi or hotspot speed with no app-level file size limit and no mobile data usage.

Built with Next.js (App Router), TypeScript, Tailwind CSS, Framer Motion, Lucide icons, `qrcode.react`, and PeerJS for WebRTC signaling.

## Features

- **Direct WebRTC DataChannel transfer.** Files are read with `File.slice()` and sent as raw binary chunks (256 KiB each). Flow control uses `bufferedAmount`, `bufferedAmountLowThreshold` (1 MiB), and a 4 MiB high-water mark, with a `bufferedamountlow` listener and abort support.
- **Instant pairing.** The host generates a unique 4-digit room code and a QR code for `/?room=CODE`. Opening the QR link, or entering the code under "or join another device", starts a direct WebRTC connection. The link is displayed as `Connected · Direct P2P LAN`.
- **Multi-file queue.** Drop files on the zone or use "Select Files / Videos / Photos". Any format is accepted (`.mp4`, `.mkv`, `.zip`, `.pdf`, `.apk`, photos, etc.). Files send one after another so memory use stays flat on the sender.
- **Live dashboard.** Every transfer shows file name, size, progress bar and percent, live speed (MB/s), ETA, and bytes transferred. You can cancel queued or active sends.
- **Auto-save with fallback.** Finished received files are assembled into a Blob and auto-downloaded. A "Save File" button stays available in the session history as a fallback when the browser blocks automatic downloads.
- **Quick text / link clipboard.** Paste a URL or note and send it over the same direct channel. The receiver gets a one-click Copy button; if the receiving tab is focused, it also copies automatically.
- **Bidirectional.** Both devices can send files and text at the same time.
- **Session history and cleanup.** Completed transfers and shared text stay visible for the session. "Clear history" releases the received file URLs from memory.

## How it works

1. **Signaling only.** PeerJS connects both browsers to a signaling server (public PeerJS cloud by default, or your own PeerServer) to exchange room presence, SDP offers/answers, and ICE candidates. No file data passes through it.
2. **Direct connection.** The peers connect with `RTCPeerConnection` using Google STUN servers (`stun:stun.l.google.com:19302`, `stun:stun1.l.google.com:19302`). On the same Wi-Fi or hotspot, WebRTC selects local host candidates for a LAN-speed link.
3. **Raw data channel.** After the PeerJS data connection opens, AeroDrop takes direct control of `conn.dataChannel` and skips PeerJS's serialization layer. Control messages are JSON strings; file data is raw `ArrayBuffer` chunks.
4. **Protocol.** The sender emits `offer` → binary chunks → `end`; the receiver replies `ack`. Both sides exchange `hello` (device info), `cancel` (abort a file), and `text` (clipboard). Incoming control strings are validated before use.
5. **QR link.** The QR code encodes `<origin>/?room=<code>`. The host peer ID is `aerodrop-v1-<code>`. If that ID is already taken on the signaling server, the host silently picks another 4-digit code and retries.

## Getting started

Requires Node.js 20.9 or newer (Next.js 16).

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

To test phone-to-laptop pairing on a local network, the page must be reachable from the phone over HTTPS (or use your deployed HTTPS URL). A QR code that encodes `http://localhost:3000` will not open on the phone; AeroDrop shows a hint when it detects localhost.

### Production build

```bash
npm run build
npm run start
```

The app is a single static client page. It deploys to Vercel with no build-time environment variables.

### Checks

```bash
npm run typecheck
npm run lint
npm run build
```

No `postinstall` script is needed: all runtime dependencies are pure JavaScript. (npm may mention an ignored `sharp` install script from Next.js; it is optional and not required by AeroDrop.)

## Environment variables

AeroDrop works with **no environment variables**. It uses the public PeerJS signaling cloud by default.

To use your own [PeerServer](https://github.com/peers/peerjs-server) for signaling, copy `.env.example` to `.env.local` and set:

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_PEER_HOST` | `0.peerjs.com` (PeerJS cloud) | Signaling server hostname |
| `NEXT_PUBLIC_PEER_PORT` | `443` | Signaling server port |
| `NEXT_PUBLIC_PEER_PATH` | `/` | Signaling server path |
| `NEXT_PUBLIC_PEER_SECURE` | `true` | Use WSS/HTTPS for signaling |

Restart the dev server or rebuild after changing these values. Only signaling goes through this server; files still travel directly between devices.

## Deploying to Vercel

1. Push this repository to GitHub/GitLab/Bitbucket.
2. Import it in Vercel. Framework preset: **Next.js**. Build command: `npm run build`. Output: default `.next`.
3. Deploy. No environment variables are required.
4. Open the HTTPS deployment on the laptop and scan the QR code with the phone.

## Using it

1. Open the app on the laptop. A 4-digit code and QR code appear under the radar.
2. On Android, scan the QR with the camera and open the link in Chrome (or open the deployed URL on both devices, then enter the laptop's 4-digit code in "or join another device").
3. Wait for **Connected · Direct P2P LAN**.
4. On the phone, tap **Select Files / Videos / Photos** or drop files into the zone. On the laptop, files download automatically as each one completes; use **Save File** if a download is blocked.
5. For links or notes, paste into **Quick text / link** and press **Send**, then click **Copy** on the other device.

## Project structure

```
app/
  globals.css          Dark theme, glass panels, radar animations
  layout.tsx           Fonts, metadata, viewport
  page.tsx             Renders the client app
  icon.svg             Favicon
components/
  TransferApp.tsx      Page layout, toasts, copy/save handlers
  PairingPanel.tsx     Radar, QR code, join form, device cards
  Radar.tsx            Animated radar with device nodes and link beam
  DropZone.tsx         Drag-and-drop and multi-file picker
  ClipboardPanel.tsx   Quick text / link send, session list, copy
  TransferList.tsx     Live dashboard rows, metrics, save/cancel
  Toasts.tsx           Animated feedback messages
  BrandMark.tsx, DeviceIcon.tsx
hooks/
  useP2P.ts            Signaling lifecycle, data channel, streaming, state
lib/
  protocol.ts          Chunk sizes, flow-control marks, validated messages
  speed.ts             Smoothed speed and ETA tracker
  format.ts            Byte, speed, ETA, file name helpers
  device.ts            Lightweight user-agent device info
  clipboard.ts         Clipboard copy with legacy fallback
  download.ts          Anchor download helper
  types.ts             Shared UI types
```

## Notes and limits

- **Two devices per room.** A third device trying to join a paired room is rejected; the host returns to "Waiting for device" when the guest leaves.
- **Local network focus.** STUN is configured as requested; no TURN relay is included. Devices on the same Wi-Fi/hotspot connect directly. Networks with strict client isolation or symmetric NAT may need a TURN server (add it to `iceServers` in `hooks/useP2P.ts`).
- **No app-level size limit.** Received files are assembled in browser memory before download, so very large files are bounded by the free memory of the receiving browser. Senders stream from disk and never hold the whole file in memory.
- **HTTPS.** Required for the Clipboard API, QR links opened on a phone, and reliable WebRTC behavior in modern browsers.
- **Signaling privacy.** The public PeerJS cloud sees room IDs and connection metadata during pairing, but never file bytes. Use a self-hosted PeerServer via the environment variables above for full control.
