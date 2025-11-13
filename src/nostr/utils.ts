import crypto from 'crypto';
import { NostrEvent, UnsignedEvent, NostrFilter } from './types';

/**
 * Generate event ID (sha256 of serialized event)
 */
export function generateEventId(event: UnsignedEvent): string {
  const serialized = JSON.stringify([
    0,
    event.pubkey,
    event.created_at,
    event.kind,
    event.tags,
    event.content,
  ]);

  return crypto.createHash('sha256').update(serialized).digest('hex');
}

/**
 * Create a mock signature for relay-generated events
 * In production, you should use proper signing with a private key
 */
export function createMockSignature(eventId: string): string {
  // For relay-generated events, we create a deterministic signature
  // In production, use proper schnorr signatures
  return crypto
    .createHash('sha256')
    .update(eventId + 'relay-signature')
    .digest('hex')
    .padEnd(128, '0');
}

/**
 * Create a complete Nostr event
 */
export function createEvent(
  pubkey: string,
  kind: number,
  content: string,
  tags: string[][] = []
): NostrEvent {
  const unsignedEvent: UnsignedEvent = {
    pubkey,
    created_at: Math.floor(Date.now() / 1000),
    kind,
    tags,
    content,
  };

  const id = generateEventId(unsignedEvent);
  const sig = createMockSignature(id);

  return {
    ...unsignedEvent,
    id,
    sig,
  };
}

/**
 * Check if event matches filter
 */
export function eventMatchesFilter(event: NostrEvent, filter: NostrFilter): boolean {
  // Check IDs
  if (filter.ids && filter.ids.length > 0) {
    if (!filter.ids.some((id) => event.id.startsWith(id))) {
      return false;
    }
  }

  // Check authors
  if (filter.authors && filter.authors.length > 0) {
    if (!filter.authors.some((author) => event.pubkey.startsWith(author))) {
      return false;
    }
  }

  // Check kinds
  if (filter.kinds && filter.kinds.length > 0) {
    if (!filter.kinds.includes(event.kind)) {
      return false;
    }
  }

  // Check timestamp filters
  if (filter.since && event.created_at < filter.since) {
    return false;
  }

  if (filter.until && event.created_at > filter.until) {
    return false;
  }

  // Check tag filters
  const tagFilters = Object.keys(filter).filter((key) => key.startsWith('#'));
  for (const tagFilter of tagFilters) {
    const tagName = tagFilter.slice(1);
    const values = (filter as any)[tagFilter];

    if (!values || values.length === 0) continue;

    const eventTags = event.tags.filter((tag) => tag[0] === tagName);
    if (eventTags.length === 0) {
      return false;
    }

    const hasMatch = eventTags.some((tag) => values.includes(tag[1]));
    if (!hasMatch) {
      return false;
    }
  }

  return true;
}

/**
 * Validate event structure
 */
export function validateEvent(event: any): event is NostrEvent {
  if (typeof event !== 'object' || event === null) return false;

  // Check required fields
  if (typeof event.id !== 'string') return false;
  if (typeof event.pubkey !== 'string') return false;
  if (typeof event.created_at !== 'number') return false;
  if (typeof event.kind !== 'number') return false;
  if (!Array.isArray(event.tags)) return false;
  if (typeof event.content !== 'string') return false;
  if (typeof event.sig !== 'string') return false;

  // Validate tags structure
  for (const tag of event.tags) {
    if (!Array.isArray(tag)) return false;
    for (const item of tag) {
      if (typeof item !== 'string') return false;
    }
  }

  return true;
}

/**
 * Validate filter structure
 */
export function validateFilter(filter: any): filter is NostrFilter {
  if (typeof filter !== 'object' || filter === null) return false;

  const validKeys = [
    'ids',
    'authors',
    'kinds',
    '#e',
    '#p',
    '#txid',
    '#block',
    '#height',
    'since',
    'until',
    'limit',
  ];

  for (const key of Object.keys(filter)) {
    if (!validKeys.includes(key) && !key.startsWith('#')) {
      return false;
    }
  }

  // Validate array fields
  if (filter.ids && !Array.isArray(filter.ids)) return false;
  if (filter.authors && !Array.isArray(filter.authors)) return false;
  if (filter.kinds && !Array.isArray(filter.kinds)) return false;

  // Validate number fields
  if (filter.since !== undefined && typeof filter.since !== 'number') return false;
  if (filter.until !== undefined && typeof filter.until !== 'number') return false;
  if (filter.limit !== undefined && typeof filter.limit !== 'number') return false;

  return true;
}

/**
 * Parse client message
 */
export function parseClientMessage(data: string): any {
  try {
    const parsed = JSON.parse(data);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return null;
    }
    return parsed;
  } catch (error) {
    return null;
  }
}

/**
 * Serialize relay message
 */
export function serializeRelayMessage(message: any): string {
  return JSON.stringify(message);
}
