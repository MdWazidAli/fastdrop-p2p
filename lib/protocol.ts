import type { DeviceInfo, DeviceKind } from './types';

/**
 * Wire protocol for the WebRTC data channel.
 *
 * Control messages are JSON strings. File bytes are raw ArrayBuffers.
 * Files are offered, streamed as binary chunks, then closed with `end`.
 * The receiver answers with `ack`. Both peers can send at the same time.
 */

export const PROTOCOL_VERSION = 1;

/** 256 KiB binary chunks. Comfortably inside the 64-256 KiB target range. */
export const CHUNK_SIZE = 256 * 1024;

/** Pause sending when this much data is queued on the data channel. */
export const HIGH_WATER_MARK = 4 * 1024 * 1024;

/** bufferedAmountLowThreshold: resume sending once the queue drains to here. */
export const LOW_WATER_MARK = 1024 * 1024;

export const PROGRESS_INTERVAL_MS = 90;
export const MAX_TEXT_LENGTH = 10_000;
export const MAX_FILE_NAME_LENGTH = 255;
export const ROOM_ID_PREFIX = 'aerodrop-v1-';

export interface HelloMessage {
  t: 'hello';
  v: number;
  device: DeviceInfo;
}

export interface OfferMessage {
  t: 'offer';
  id: string;
  name: string;
  size: number;
  mime: string;
}

export interface EndMessage {
  t: 'end';
  id: string;
}

export interface CancelMessage {
  t: 'cancel';
  id: string;
}

export interface AckMessage {
  t: 'ack';
  id: string;
  ok: boolean;
  error?: string;
}

export interface TextMessage {
  t: 'text';
  id: string;
  text: string;
  createdAt: number;
}

export type ControlMessage =
  | HelloMessage
  | OfferMessage
  | EndMessage
  | CancelMessage
  | AckMessage
  | TextMessage;

export function roomPeerId(code: string): string {
  return `${ROOM_ID_PREFIX}${code}`;
}

export function encodeControl(message: ControlMessage): string {
  return JSON.stringify(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function shortString(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return trimmed.slice(0, maxLength);
}

const DEVICE_KINDS: readonly DeviceKind[] = ['phone', 'tablet', 'laptop', 'unknown'];

function parseDevice(value: unknown): DeviceInfo | null {
  if (!isRecord(value)) return null;
  const kind = DEVICE_KINDS.includes(value.kind as DeviceKind)
    ? (value.kind as DeviceKind)
    : 'unknown';
  const name = shortString(value.name, 80);
  const browser = shortString(value.browser, 40);
  const os = shortString(value.os, 40);
  if (!name || !browser || !os) return null;
  return { kind, name, browser, os };
}

/** Parse and validate an untrusted control string coming from the remote peer. */
export function parseControl(raw: string): ControlMessage | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;

  switch (parsed.t) {
    case 'hello': {
      const device = parseDevice(parsed.device);
      if (!device) return null;
      return {
        t: 'hello',
        v: typeof parsed.v === 'number' && Number.isFinite(parsed.v) ? parsed.v : PROTOCOL_VERSION,
        device,
      };
    }
    case 'offer': {
      const id = shortString(parsed.id, 80);
      const name = shortString(parsed.name, MAX_FILE_NAME_LENGTH);
      const size = parsed.size;
      if (!id || !name) return null;
      if (typeof size !== 'number' || !Number.isFinite(size) || size < 0) return null;
      return {
        t: 'offer',
        id,
        name,
        size: Math.floor(size),
        mime: typeof parsed.mime === 'string' ? parsed.mime.slice(0, 128) : '',
      };
    }
    case 'end': {
      const id = shortString(parsed.id, 80);
      return id ? { t: 'end', id } : null;
    }
    case 'cancel': {
      const id = shortString(parsed.id, 80);
      return id ? { t: 'cancel', id } : null;
    }
    case 'ack': {
      const id = shortString(parsed.id, 80);
      if (!id) return null;
      const error = typeof parsed.error === 'string' ? parsed.error.slice(0, 200) : undefined;
      return { t: 'ack', id, ok: parsed.ok === true, error };
    }
    case 'text': {
      const id = shortString(parsed.id, 80);
      if (!id || typeof parsed.text !== 'string') return null;
      const text = parsed.text;
      if (text.trim().length === 0 || text.length > MAX_TEXT_LENGTH) return null;
      return {
        t: 'text',
        id,
        text,
        createdAt:
          typeof parsed.createdAt === 'number' && Number.isFinite(parsed.createdAt)
            ? parsed.createdAt
            : Date.now(),
      };
    }
    default:
      return null;
  }
}
