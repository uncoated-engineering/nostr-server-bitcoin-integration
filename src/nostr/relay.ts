import WebSocket, { WebSocketServer } from 'ws';
import http from 'http';
import { EventStore } from './event-store';
import {
  NostrEvent,
  NostrFilter,
  Subscription,
  RelayInfo,
  ClientMessage,
} from './types';
import {
  parseClientMessage,
  serializeRelayMessage,
  validateEvent,
  validateFilter,
} from './utils';
import logger from '../utils/logger';
import config from '../config/config';

export class NostrRelay {
  private wss: WebSocketServer;
  private server: http.Server;
  private eventStore: EventStore;
  private subscriptions: Map<WebSocket, Map<string, Subscription>> = new Map();

  constructor(port: number, eventStore: EventStore) {
    this.eventStore = eventStore;

    // Create HTTP server for NIP-11 support
    this.server = http.createServer((req, res) => {
      if (req.headers.accept === 'application/nostr+json') {
        this.handleNIP11Request(req, res);
      } else if (req.url === '/health') {
        this.handleHealthCheck(req, res);
      } else {
        res.writeHead(404);
        res.end('Not Found');
      }
    });

    // Create WebSocket server
    this.wss = new WebSocketServer({ server: this.server });

    this.wss.on('connection', (ws: WebSocket) => {
      this.handleConnection(ws);
    });

    this.server.listen(port, () => {
      logger.info(`Nostr relay listening on port ${port}`);
    });
  }

  /**
   * Handle new WebSocket connection
   */
  private handleConnection(ws: WebSocket): void {
    logger.info('New client connected');
    this.subscriptions.set(ws, new Map());

    ws.on('message', (data: Buffer) => {
      this.handleMessage(ws, data.toString());
    });

    ws.on('close', () => {
      logger.info('Client disconnected');
      this.subscriptions.delete(ws);
    });

    ws.on('error', (error) => {
      logger.error(`WebSocket error: ${error.message}`);
    });
  }

  /**
   * Handle client message
   */
  private handleMessage(ws: WebSocket, data: string): void {
    const message = parseClientMessage(data);

    if (!message) {
      this.sendNotice(ws, 'Invalid message format');
      return;
    }

    const [type, ...rest] = message;

    switch (type) {
      case 'EVENT':
        this.handleEventMessage(ws, rest[0]);
        break;

      case 'REQ':
        this.handleReqMessage(ws, rest[0], rest.slice(1));
        break;

      case 'CLOSE':
        this.handleCloseMessage(ws, rest[0]);
        break;

      default:
        this.sendNotice(ws, `Unknown message type: ${type}`);
    }
  }

  /**
   * Handle EVENT message (client publishing event)
   */
  private handleEventMessage(ws: WebSocket, event: any): void {
    if (!validateEvent(event)) {
      this.sendOK(ws, event?.id || '', false, 'Invalid event format');
      return;
    }

    // Add event to store
    const added = this.eventStore.addEvent(event);

    if (added) {
      this.sendOK(ws, event.id, true, '');
      // Broadcast to all subscribers
      this.broadcastEvent(event);
    } else {
      this.sendOK(ws, event.id, true, 'duplicate: event already exists');
    }
  }

  /**
   * Handle REQ message (subscription)
   */
  private handleReqMessage(ws: WebSocket, subscriptionId: string, filters: any[]): void {
    if (!subscriptionId || typeof subscriptionId !== 'string') {
      this.sendNotice(ws, 'Invalid subscription ID');
      return;
    }

    // Validate filters
    const validFilters: NostrFilter[] = [];
    for (const filter of filters) {
      if (validateFilter(filter)) {
        validFilters.push(filter);
      }
    }

    if (validFilters.length === 0) {
      this.sendNotice(ws, 'No valid filters provided');
      return;
    }

    // Store subscription
    const clientSubs = this.subscriptions.get(ws);
    if (clientSubs) {
      clientSubs.set(subscriptionId, {
        id: subscriptionId,
        filters: validFilters,
        createdAt: Date.now(),
      });
    }

    // Send matching events from store
    const matchingEvents = new Set<NostrEvent>();

    for (const filter of validFilters) {
      const events = this.eventStore.queryEvents(filter);
      events.forEach((event) => matchingEvents.add(event));
    }

    // Send events
    for (const event of matchingEvents) {
      this.sendEvent(ws, subscriptionId, event);
    }

    // Send EOSE (End of Stored Events)
    this.sendEOSE(ws, subscriptionId);

    logger.debug(`Subscription ${subscriptionId} created with ${validFilters.length} filters`);
  }

  /**
   * Handle CLOSE message (close subscription)
   */
  private handleCloseMessage(ws: WebSocket, subscriptionId: string): void {
    const clientSubs = this.subscriptions.get(ws);
    if (clientSubs) {
      clientSubs.delete(subscriptionId);
      logger.debug(`Subscription ${subscriptionId} closed`);
    }
  }

  /**
   * Broadcast event to all matching subscribers
   */
  private broadcastEvent(event: NostrEvent): void {
    let sentCount = 0;

    for (const [ws, subs] of this.subscriptions.entries()) {
      for (const [subId, subscription] of subs.entries()) {
        // Check if event matches any filter
        const matches = subscription.filters.some((filter) =>
          this.eventMatchesFilter(event, filter)
        );

        if (matches) {
          this.sendEvent(ws, subId, event);
          sentCount++;
        }
      }
    }

    if (sentCount > 0) {
      logger.debug(`Event ${event.id.slice(0, 8)} sent to ${sentCount} subscribers`);
    }
  }

  /**
   * Import eventMatchesFilter to avoid circular dependency
   */
  private eventMatchesFilter(event: NostrEvent, filter: NostrFilter): boolean {
    return require('./utils').eventMatchesFilter(event, filter);
  }

  /**
   * Send EVENT message to client
   */
  private sendEvent(ws: WebSocket, subscriptionId: string, event: NostrEvent): void {
    const message: ['EVENT', string, NostrEvent] = ['EVENT', subscriptionId, event];
    this.send(ws, message);
  }

  /**
   * Send EOSE message to client
   */
  private sendEOSE(ws: WebSocket, subscriptionId: string): void {
    const message: ['EOSE', string] = ['EOSE', subscriptionId];
    this.send(ws, message);
  }

  /**
   * Send OK message to client
   */
  private sendOK(ws: WebSocket, eventId: string, success: boolean, message: string): void {
    const msg: ['OK', string, boolean, string] = ['OK', eventId, success, message];
    this.send(ws, msg);
  }

  /**
   * Send NOTICE message to client
   */
  private sendNotice(ws: WebSocket, notice: string): void {
    const message: ['NOTICE', string] = ['NOTICE', notice];
    this.send(ws, message);
  }

  /**
   * Send message to client
   */
  private send(ws: WebSocket, message: any): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serializeRelayMessage(message));
    }
  }

  /**
   * Handle NIP-11 request (relay information document)
   */
  private handleNIP11Request(req: http.IncomingMessage, res: http.ServerResponse): void {
    const info: RelayInfo = {
      name: config.relayName,
      description: config.relayDescription,
      pubkey: config.relayPubkey,
      contact: config.relayContact,
      supported_nips: [1, 11], // NIP-01 (basic protocol), NIP-11 (relay info)
      software: 'nostr-bitcoin-bridge',
      version: '1.0.0',
    };

    res.writeHead(200, {
      'Content-Type': 'application/nostr+json',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(JSON.stringify(info));
  }

  /**
   * Handle health check request
   */
  private handleHealthCheck(req: http.IncomingMessage, res: http.ServerResponse): void {
    const health = {
      status: 'healthy',
      uptime: process.uptime(),
      events: this.eventStore.getEventCount(),
      connections: this.subscriptions.size,
      eventsByKind: this.eventStore.getEventCountsByKind(),
    };

    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(JSON.stringify(health));
  }

  /**
   * Publish event from relay (for Bitcoin data)
   */
  publishEvent(event: NostrEvent): void {
    // Add to store
    this.eventStore.addEvent(event);

    // Broadcast to subscribers
    this.broadcastEvent(event);

    logger.debug(`Published event ${event.id.slice(0, 8)} (kind: ${event.kind})`);
  }

  /**
   * Get connected client count
   */
  getConnectionCount(): number {
    return this.subscriptions.size;
  }

  /**
   * Close relay
   */
  close(): void {
    this.wss.close();
    this.server.close();
    logger.info('Nostr relay closed');
  }
}

export default NostrRelay;
