import {
  generateEventId,
  createEvent,
  eventMatchesFilter,
  validateEvent,
  validateFilter,
} from '../utils';
import { NostrEvent, NostrFilter, UnsignedEvent } from '../types';

describe('Nostr Utils', () => {
  describe('generateEventId', () => {
    it('should generate a valid event ID', () => {
      const unsignedEvent: UnsignedEvent = {
        pubkey: '0000000000000000000000000000000000000000000000000000000000000000',
        created_at: 1234567890,
        kind: 1,
        tags: [],
        content: 'test content',
      };

      const id = generateEventId(unsignedEvent);
      expect(id).toHaveLength(64);
      expect(id).toMatch(/^[0-9a-f]{64}$/);
    });

    it('should generate same ID for same event', () => {
      const unsignedEvent: UnsignedEvent = {
        pubkey: '0000000000000000000000000000000000000000000000000000000000000000',
        created_at: 1234567890,
        kind: 1,
        tags: [],
        content: 'test content',
      };

      const id1 = generateEventId(unsignedEvent);
      const id2 = generateEventId(unsignedEvent);
      expect(id1).toBe(id2);
    });

    it('should generate different IDs for different events', () => {
      const event1: UnsignedEvent = {
        pubkey: '0000000000000000000000000000000000000000000000000000000000000000',
        created_at: 1234567890,
        kind: 1,
        tags: [],
        content: 'test content 1',
      };

      const event2: UnsignedEvent = {
        pubkey: '0000000000000000000000000000000000000000000000000000000000000000',
        created_at: 1234567890,
        kind: 1,
        tags: [],
        content: 'test content 2',
      };

      const id1 = generateEventId(event1);
      const id2 = generateEventId(event2);
      expect(id1).not.toBe(id2);
    });
  });

  describe('createEvent', () => {
    it('should create a complete event', () => {
      const pubkey = '0000000000000000000000000000000000000000000000000000000000000000';
      const event = createEvent(pubkey, 1, 'test content', [['tag1', 'value1']]);

      expect(event).toHaveProperty('id');
      expect(event).toHaveProperty('pubkey', pubkey);
      expect(event).toHaveProperty('created_at');
      expect(event).toHaveProperty('kind', 1);
      expect(event).toHaveProperty('tags');
      expect(event).toHaveProperty('content', 'test content');
      expect(event).toHaveProperty('sig');
      expect(event.id).toHaveLength(64);
      expect(event.sig).toHaveLength(128);
    });
  });

  describe('eventMatchesFilter', () => {
    const testEvent: NostrEvent = {
      id: '0000000000000000000000000000000000000000000000000000000000000001',
      pubkey: '1111111111111111111111111111111111111111111111111111111111111111',
      created_at: 1234567890,
      kind: 30001,
      tags: [
        ['block', 'abcdef'],
        ['height', '123'],
      ],
      content: 'test',
      sig: '0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
    };

    it('should match event by kind', () => {
      const filter: NostrFilter = { kinds: [30001] };
      expect(eventMatchesFilter(testEvent, filter)).toBe(true);
    });

    it('should not match event with wrong kind', () => {
      const filter: NostrFilter = { kinds: [30002] };
      expect(eventMatchesFilter(testEvent, filter)).toBe(false);
    });

    it('should match event by author', () => {
      const filter: NostrFilter = { authors: ['1111111111111111111111111111111111111111111111111111111111111111'] };
      expect(eventMatchesFilter(testEvent, filter)).toBe(true);
    });

    it('should match event by partial author', () => {
      const filter: NostrFilter = { authors: ['1111'] };
      expect(eventMatchesFilter(testEvent, filter)).toBe(true);
    });

    it('should match event by tag', () => {
      const filter: NostrFilter = { '#block': ['abcdef'] };
      expect(eventMatchesFilter(testEvent, filter)).toBe(true);
    });

    it('should not match event with wrong tag', () => {
      const filter: NostrFilter = { '#block': ['xyz'] };
      expect(eventMatchesFilter(testEvent, filter)).toBe(false);
    });

    it('should match event with since filter', () => {
      const filter: NostrFilter = { since: 1234567880 };
      expect(eventMatchesFilter(testEvent, filter)).toBe(true);
    });

    it('should not match event with since filter in future', () => {
      const filter: NostrFilter = { since: 1234567900 };
      expect(eventMatchesFilter(testEvent, filter)).toBe(false);
    });

    it('should match event with until filter', () => {
      const filter: NostrFilter = { until: 1234567900 };
      expect(eventMatchesFilter(testEvent, filter)).toBe(true);
    });

    it('should not match event with until filter in past', () => {
      const filter: NostrFilter = { until: 1234567880 };
      expect(eventMatchesFilter(testEvent, filter)).toBe(false);
    });
  });

  describe('validateEvent', () => {
    it('should validate a correct event', () => {
      const event: NostrEvent = {
        id: '0000000000000000000000000000000000000000000000000000000000000001',
        pubkey: '1111111111111111111111111111111111111111111111111111111111111111',
        created_at: 1234567890,
        kind: 1,
        tags: [['tag', 'value']],
        content: 'test',
        sig: '0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
      };

      expect(validateEvent(event)).toBe(true);
    });

    it('should reject event with missing id', () => {
      const event: any = {
        pubkey: '1111111111111111111111111111111111111111111111111111111111111111',
        created_at: 1234567890,
        kind: 1,
        tags: [],
        content: 'test',
        sig: '0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
      };

      expect(validateEvent(event)).toBe(false);
    });

    it('should reject event with invalid tags', () => {
      const event: any = {
        id: '0000000000000000000000000000000000000000000000000000000000000001',
        pubkey: '1111111111111111111111111111111111111111111111111111111111111111',
        created_at: 1234567890,
        kind: 1,
        tags: ['invalid'],
        content: 'test',
        sig: '0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
      };

      expect(validateEvent(event)).toBe(false);
    });
  });

  describe('validateFilter', () => {
    it('should validate a correct filter', () => {
      const filter: NostrFilter = {
        kinds: [1],
        authors: ['1111111111111111111111111111111111111111111111111111111111111111'],
        since: 1234567890,
        limit: 10,
      };

      expect(validateFilter(filter)).toBe(true);
    });

    it('should reject filter with invalid kinds', () => {
      const filter: any = {
        kinds: 'invalid',
      };

      expect(validateFilter(filter)).toBe(false);
    });

    it('should reject filter with invalid since', () => {
      const filter: any = {
        since: 'invalid',
      };

      expect(validateFilter(filter)).toBe(false);
    });
  });
});
