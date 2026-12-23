export type DeviceKind = 'phone' | 'tablet' | 'laptop' | 'unknown';

export interface DeviceInfo {
  kind: DeviceKind;
  name: string;
  browser: string;
  os: string;
}

export type Role = 'host' | 'guest';

export type ConnectionState =
  | 'starting'
  | 'waiting'
  | 'connecting'
  | 'connected'
  | 'error';

/** How the WebRTC ICE candidate pair carries data. */
export type ConnectionRoute = 'unknown' | 'lan' | 'direct' | 'relay';

export type TransferDirection = 'send' | 'receive';

export type TransferStatus =
  | 'queued'
  | 'transferring'
  | 'completed'
  | 'error'
  | 'cancelled';

export interface TransferItem {
  id: string;
  direction: TransferDirection;
  name: string;
  size: number;
  mime: string;
  transferred: number;
  speedBps: number;
  etaSeconds: number | null;
  status: TransferStatus;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  durationMs?: number;
  error?: string;
  /** Object URL of a received file. Kept for the session so it can be saved again. */
  url?: string;
  /** True when the automatic browser download was triggered on receipt. */
  autoDownloaded?: boolean;
}

export interface TextItem {
  id: string;
  direction: TransferDirection;
  text: string;
  createdAt: number;
  autoCopied?: boolean;
}
