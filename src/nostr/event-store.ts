import { NostrEvent, NostrFilter } from './types';
import { eventMatchesFilter } from './utils';
import logger from '../utils/logger';

export class EventStore {
  private events: Map<string, NostrEvent> = new Map();
  private eventsByKind: Map<number, Set<string>> = new Map();
  private eventsByAuthor: Map<string, Set<string>> = new Map();
  private maxEvents: number;
  private retentionMs: number;

  constructor(maxEvents: number = 10000, retentionHours: number = 168) {
    this.maxEvents = maxEvents;
    this.retentionMs = retentionHours * 60 * 60 * 1000;

    // Start cleanup interval (run every hour)
    setInterval(() => this.cleanup(), 60 * 60 * 1000);

    logger.info(
      `Event store initialized: max ${maxEvents} events, retention ${retentionHours}h`
    );
  }

  /**
   * Add event to store
   */
  addEvent(event: NostrEvent): boolean {
    // Check if event already exists
    if (this.events.has(event.id)) {
      return false;
    }

    // Check if we need to make space
    if (this.events.size >= this.maxEvents) {
      this.evictOldest();
    }

    // Store event
    this.events.set(event.id, event);

    // Index by kind
    if (!this.eventsByKind.has(event.kind)) {
      this.eventsByKind.set(event.kind, new Set());
    }
    this.eventsByKind.get(event.kind)!.add(event.id);

    // Index by author
    if (!this.eventsByAuthor.has(event.pubkey)) {
      this.eventsByAuthor.set(event.pubkey, new Set());
    }
    this.eventsByAuthor.get(event.pubkey)!.add(event.id);

    logger.debug(`Event ${event.id.slice(0, 8)} added to store (kind: ${event.kind})`);
    return true;
  }

  /**
   * Get event by ID
   */
  getEvent(id: string): NostrEvent | undefined {
    return this.events.get(id);
  }

  /**
   * Query events by filter
   */
  queryEvents(filter: NostrFilter): NostrEvent[] {
    let candidateIds: Set<string>;

    // Optimize query by starting with most restrictive filter
    if (filter.ids && filter.ids.length > 0) {
      // Start with specific IDs
      candidateIds = new Set(
        filter.ids.filter((id) => this.events.has(id))
      );
    } else if (filter.kinds && filter.kinds.length > 0) {
      // Start with events of specific kinds
      candidateIds = new Set();
      for (const kind of filter.kinds) {
        const kindEvents = this.eventsByKind.get(kind);
        if (kindEvents) {
          kindEvents.forEach((id) => candidateIds.add(id));
        }
      }
    } else if (filter.authors && filter.authors.length > 0) {
      // Start with events from specific authors
      candidateIds = new Set();
      for (const author of filter.authors) {
        const authorEvents = this.eventsByAuthor.get(author);
        if (authorEvents) {
          authorEvents.forEach((id) => candidateIds.add(id));
        }
      }
    } else {
      // No optimization possible, check all events
      candidateIds = new Set(this.events.keys());
    }

    // Filter candidate events
    const results: NostrEvent[] = [];
    for (const id of candidateIds) {
      const event = this.events.get(id);
      if (event && eventMatchesFilter(event, filter)) {
        results.push(event);
      }
    }

    // Sort by created_at (newest first)
    results.sort((a, b) => b.created_at - a.created_at);

    // Apply limit
    if (filter.limit && filter.limit > 0) {
      return results.slice(0, filter.limit);
    }

    return results;
  }

  /**
   * Get total event count
   */
  getEventCount(): number {
    return this.events.size;
  }

  /**
   * Get event counts by kind
   */
  getEventCountsByKind(): Record<number, number> {
    const counts: Record<number, number> = {};
    for (const [kind, eventIds] of this.eventsByKind.entries()) {
      counts[kind] = eventIds.size;
    }
    return counts;
  }

  /**
   * Remove old events based on retention policy
   */
  private cleanup(): void {
    const now = Date.now();
    const cutoffTime = Math.floor((now - this.retentionMs) / 1000);
    let removed = 0;

    for (const [id, event] of this.events.entries()) {
      if (event.created_at < cutoffTime) {
        this.removeEvent(id);
        removed++;
      }
    }

    if (removed > 0) {
      logger.info(`Cleaned up ${removed} old events from store`);
    }
  }

  /**
   * Evict oldest event to make space
   */
  private evictOldest(): void {
    let oldestId: string | null = null;
    let oldestTime = Infinity;

    for (const [id, event] of this.events.entries()) {
      if (event.created_at < oldestTime) {
        oldestTime = event.created_at;
        oldestId = id;
      }
    }

    if (oldestId) {
      this.removeEvent(oldestId);
      logger.debug(`Evicted oldest event ${oldestId.slice(0, 8)} to make space`);
    }
  }

  /**
   * Remove event from store and indices
   */
  private removeEvent(id: string): void {
    const event = this.events.get(id);
    if (!event) return;

    // Remove from main store
    this.events.delete(id);

    // Remove from kind index
    const kindEvents = this.eventsByKind.get(event.kind);
    if (kindEvents) {
      kindEvents.delete(id);
      if (kindEvents.size === 0) {
        this.eventsByKind.delete(event.kind);
      }
    }

    // Remove from author index
    const authorEvents = this.eventsByAuthor.get(event.pubkey);
    if (authorEvents) {
      authorEvents.delete(id);
      if (authorEvents.size === 0) {
        this.eventsByAuthor.delete(event.pubkey);
      }
    }
  }

  /**
   * Clear all events
   */
  clear(): void {
    this.events.clear();
    this.eventsByKind.clear();
    this.eventsByAuthor.clear();
    logger.info('Event store cleared');
  }
}

export default EventStore;
