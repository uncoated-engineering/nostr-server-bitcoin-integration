/**
 * Nostr Event (NIP-01)
 */
export interface NostrEvent {
  id: string;
  pubkey: string;
  created_at: number;
  kind: number;
  tags: string[][];
  content: string;
  sig: string;
}

/**
 * Unsigned Nostr Event
 */
export interface UnsignedEvent {
  pubkey: string;
  created_at: number;
  kind: number;
  tags: string[][];
  content: string;
}

/**
 * Nostr Filter (NIP-01)
 */
export interface NostrFilter {
  ids?: string[];
  authors?: string[];
  kinds?: number[];
  '#e'?: string[];
  '#p'?: string[];
  '#txid'?: string[];
  '#block'?: string[];
  '#height'?: string[];
  since?: number;
  until?: number;
  limit?: number;
}

/**
 * Client message types
 */
export type ClientMessage =
  | ['EVENT', NostrEvent]
  | ['REQ', string, ...NostrFilter[]]
  | ['CLOSE', string];

/**
 * Relay message types
 */
export type RelayMessage =
  | ['EVENT', string, NostrEvent]
  | ['EOSE', string]
  | ['NOTICE', string]
  | ['OK', string, boolean, string];

/**
 * Relay Information Document (NIP-11)
 */
export interface RelayInfo {
  name: string;
  description: string;
  pubkey: string;
  contact: string;
  supported_nips: number[];
  software: string;
  version: string;
}

/**
 * Bitcoin Event Kinds (Custom)
 */
export enum BitcoinEventKind {
  NEW_BLOCK = 30001,
  TRANSACTION_CONFIRMED = 30002,
  MEMPOOL_TRANSACTION = 30003,
  FEE_ESTIMATE = 30004,
}

/**
 * Subscription
 */
export interface Subscription {
  id: string;
  filters: NostrFilter[];
  createdAt: number;
}
