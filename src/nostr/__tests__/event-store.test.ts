import { EventStore } from '../event-store';
import { NostrEvent } from '../types';
import { createEvent } from '../utils';

describe('EventStore', () => {
  let store: EventStore;

  beforeEach(() => {
    store = new EventStore(100, 24); // 100 events max, 24 hours retention
  });

  describe('addEvent', () => {
    it('should add event successfully', () => {
      const event = createEvent('0000000000000000000000000000000000000000000000000000000000000000', 1, 'test');
      const result = store.addEvent(event);

      expect(result).toBe(true);
      expect(store.getEventCount()).toBe(1);
    });

    it('should not add duplicate event', () => {
      const event = createEvent('0000000000000000000000000000000000000000000000000000000000000000', 1, 'test');

      store.addEvent(event);
      const result = store.addEvent(event);

      expect(result).toBe(false);
      expect(store.getEventCount()).toBe(1);
    });

    it('should handle multiple events', () => {
      const event1 = createEvent('0000000000000000000000000000000000000000000000000000000000000000', 1, 'test1');
      const event2 = createEvent('0000000000000000000000000000000000000000000000000000000000000000', 1, 'test2');
      const event3 = createEvent('0000000000000000000000000000000000000000000000000000000000000000', 1, 'test3');

      store.addEvent(event1);
      store.addEvent(event2);
      store.addEvent(event3);

      expect(store.getEventCount()).toBe(3);
    });
  });

  describe('getEvent', () => {
    it('should retrieve event by ID', () => {
      const event = createEvent('0000000000000000000000000000000000000000000000000000000000000000', 1, 'test');
      store.addEvent(event);

      const retrieved = store.getEvent(event.id);
      expect(retrieved).toEqual(event);
    });

    it('should return undefined for non-existent event', () => {
      const retrieved = store.getEvent('nonexistent');
      expect(retrieved).toBeUndefined();
    });
  });

  describe('queryEvents', () => {
    beforeEach(() => {
      // Add test events
      const pubkey1 = '1111111111111111111111111111111111111111111111111111111111111111';
      const pubkey2 = '2222222222222222222222222222222222222222222222222222222222222222';

      store.addEvent(createEvent(pubkey1, 1, 'content1', [['tag', 'value1']]));
      store.addEvent(createEvent(pubkey1, 1, 'content2', [['tag', 'value2']]));
      store.addEvent(createEvent(pubkey2, 30001, 'content3', [['block', 'abc']]));
      store.addEvent(createEvent(pubkey2, 30002, 'content4', [['txid', 'xyz']]));
    });

    it('should query events by kind', () => {
      const results = store.queryEvents({ kinds: [1] });
      expect(results).toHaveLength(2);
      expect(results.every(e => e.kind === 1)).toBe(true);
    });

    it('should query events by author', () => {
      const pubkey1 = '1111111111111111111111111111111111111111111111111111111111111111';
      const results = store.queryEvents({ authors: [pubkey1] });
      expect(results).toHaveLength(2);
      expect(results.every(e => e.pubkey === pubkey1)).toBe(true);
    });

    it('should query events by tag', () => {
      const results = store.queryEvents({ '#block': ['abc'] });
      expect(results).toHaveLength(1);
      expect(results[0].kind).toBe(30001);
    });

    it('should apply limit', () => {
      const results = store.queryEvents({ limit: 2 });
      expect(results).toHaveLength(2);
    });

    it('should return events sorted by created_at (newest first)', () => {
      const results = store.queryEvents({});
      expect(results.length).toBeGreaterThan(1);

      for (let i = 1; i < results.length; i++) {
        expect(results[i - 1].created_at).toBeGreaterThanOrEqual(results[i].created_at);
      }
    });

    it('should combine multiple filters', () => {
      const pubkey2 = '2222222222222222222222222222222222222222222222222222222222222222';
      const results = store.queryEvents({
        kinds: [30001],
        authors: [pubkey2],
      });
      expect(results).toHaveLength(1);
      expect(results[0].kind).toBe(30001);
      expect(results[0].pubkey).toBe(pubkey2);
    });
  });

  describe('getEventCountsByKind', () => {
    it('should return correct counts by kind', () => {
      const pubkey = '0000000000000000000000000000000000000000000000000000000000000000';

      store.addEvent(createEvent(pubkey, 1, 'test1'));
      store.addEvent(createEvent(pubkey, 1, 'test2'));
      store.addEvent(createEvent(pubkey, 30001, 'test3'));

      const counts = store.getEventCountsByKind();
      expect(counts[1]).toBe(2);
      expect(counts[30001]).toBe(1);
    });
  });

  describe('clear', () => {
    it('should clear all events', () => {
      const event = createEvent('0000000000000000000000000000000000000000000000000000000000000000', 1, 'test');
      store.addEvent(event);

      expect(store.getEventCount()).toBe(1);

      store.clear();

      expect(store.getEventCount()).toBe(0);
    });
  });
});
