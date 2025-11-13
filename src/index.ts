import config from './config/config';
import logger from './utils/logger';
import { BitcoinRPCClient } from './bitcoin/rpc-client';
import { EventStore } from './nostr/event-store';
import { NostrRelay } from './nostr/relay';
import { BlockPublisher } from './publishers/block-publisher';
import { TransactionPublisher } from './publishers/transaction-publisher';
import { MempoolPublisher } from './publishers/mempool-publisher';

class NostrBitcoinBridge {
  private bitcoinClient: BitcoinRPCClient;
  private eventStore: EventStore;
  private relay: NostrRelay;
  private blockPublisher: BlockPublisher | null = null;
  private transactionPublisher: TransactionPublisher | null = null;
  private mempoolPublisher: MempoolPublisher | null = null;

  constructor() {
    logger.info('Initializing Nostr Bitcoin Bridge...');

    // Initialize Bitcoin RPC client
    this.bitcoinClient = new BitcoinRPCClient(
      config.bitcoinRpc.host,
      config.bitcoinRpc.port,
      config.bitcoinRpc.user,
      config.bitcoinRpc.password,
      config.bitcoinRpc.timeout
    );

    // Initialize event store
    this.eventStore = new EventStore(
      config.storage.maxEventsInMemory,
      config.storage.eventRetentionHours
    );

    // Initialize Nostr relay
    this.relay = new NostrRelay(config.port, this.eventStore);

    // Use a deterministic relay pubkey (in production, use a real keypair)
    const relayPubkey =
      config.relayPubkey ||
      '0000000000000000000000000000000000000000000000000000000000000000';

    // Initialize publishers based on configuration
    if (config.publishing.blocks) {
      this.blockPublisher = new BlockPublisher(
        this.bitcoinClient,
        this.relay,
        relayPubkey,
        config.publishing.blockPollInterval
      );
    }

    if (config.publishing.transactions) {
      this.transactionPublisher = new TransactionPublisher(
        this.bitcoinClient,
        this.relay,
        relayPubkey
      );
    }

    if (config.publishing.mempool) {
      this.mempoolPublisher = new MempoolPublisher(
        this.bitcoinClient,
        this.relay,
        relayPubkey,
        config.publishing.mempoolPollInterval
      );
    }
  }

  /**
   * Start the bridge service
   */
  async start(): Promise<void> {
    try {
      // Test Bitcoin Core connection
      logger.info('Testing Bitcoin Core connection...');
      const connected = await this.bitcoinClient.testConnection();

      if (!connected) {
        throw new Error('Failed to connect to Bitcoin Core');
      }

      // Get blockchain info
      const blockchainInfo = await this.bitcoinClient.getBlockchainInfo();
      logger.info(`Connected to Bitcoin ${blockchainInfo.chain} network`);
      logger.info(`Current block height: ${blockchainInfo.blocks}`);
      logger.info(`Sync progress: ${(blockchainInfo.verificationprogress * 100).toFixed(2)}%`);

      if (blockchainInfo.initialblockdownload) {
        logger.warn('Bitcoin Core is still in initial block download');
      }

      // Get network info
      const networkInfo = await this.bitcoinClient.getNetworkInfo();
      logger.info(`Bitcoin Core version: ${networkInfo.subversion}`);
      logger.info(`Connected peers: ${networkInfo.connections}`);

      // Start publishers
      if (this.blockPublisher) {
        await this.blockPublisher.start();
        logger.info('Block publisher started');
      }

      if (this.mempoolPublisher) {
        await this.mempoolPublisher.start();
        logger.info('Mempool publisher started');
      }

      // Log relay info
      logger.info(`Nostr relay: ${config.relayName}`);
      logger.info(`WebSocket endpoint: ws://localhost:${config.port}`);
      logger.info(`HTTP endpoint: http://localhost:${config.port}`);
      logger.info('');
      logger.info('Nostr Bitcoin Bridge is running!');
      logger.info('Press Ctrl+C to stop');

      // Log status every 5 minutes
      setInterval(() => {
        this.logStatus();
      }, 5 * 60 * 1000);
    } catch (error: any) {
      logger.error(`Failed to start bridge: ${error.message}`);
      process.exit(1);
    }
  }

  /**
   * Stop the bridge service
   */
  stop(): void {
    logger.info('Stopping Nostr Bitcoin Bridge...');

    if (this.blockPublisher) {
      this.blockPublisher.stop();
    }

    if (this.mempoolPublisher) {
      this.mempoolPublisher.stop();
    }

    this.relay.close();

    logger.info('Nostr Bitcoin Bridge stopped');
  }

  /**
   * Log current status
   */
  private async logStatus(): Promise<void> {
    try {
      const eventCount = this.eventStore.getEventCount();
      const connectionCount = this.relay.getConnectionCount();
      const eventsByKind = this.eventStore.getEventCountsByKind();
      const mempoolSize = this.mempoolPublisher?.getMempoolSize() || 0;

      logger.info('=== Status Report ===');
      logger.info(`Stored events: ${eventCount}`);
      logger.info(`Connected clients: ${connectionCount}`);
      logger.info(`Mempool size: ${mempoolSize} transactions`);
      logger.info(`Events by kind: ${JSON.stringify(eventsByKind)}`);

      // Get current block height
      const blockHeight = await this.bitcoinClient.getBlockCount();
      logger.info(`Current block height: ${blockHeight}`);
      logger.info('====================');
    } catch (error: any) {
      logger.error(`Error logging status: ${error.message}`);
    }
  }
}

// Create and start the bridge
const bridge = new NostrBitcoinBridge();

// Handle graceful shutdown
process.on('SIGINT', () => {
  logger.info('');
  logger.info('Received SIGINT, shutting down gracefully...');
  bridge.stop();
  process.exit(0);
});

process.on('SIGTERM', () => {
  logger.info('Received SIGTERM, shutting down gracefully...');
  bridge.stop();
  process.exit(0);
});

// Start the bridge
bridge.start().catch((error) => {
  logger.error(`Fatal error: ${error.message}`);
  process.exit(1);
});
