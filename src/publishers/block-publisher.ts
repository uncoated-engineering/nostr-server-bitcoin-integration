import { BitcoinRPCClient } from '../bitcoin/rpc-client';
import { NostrRelay } from '../nostr/relay';
import { BitcoinEventKind } from '../nostr/types';
import { createEvent } from '../nostr/utils';
import logger from '../utils/logger';

export class BlockPublisher {
  private lastBlockHeight: number = 0;
  private pollInterval: NodeJS.Timeout | null = null;
  private isRunning: boolean = false;

  constructor(
    private bitcoinClient: BitcoinRPCClient,
    private relay: NostrRelay,
    private relayPubkey: string,
    private intervalMs: number = 5000
  ) {}

  /**
   * Start polling for new blocks
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('Block publisher already running');
      return;
    }

    this.isRunning = true;

    // Get initial block height
    try {
      this.lastBlockHeight = await this.bitcoinClient.getBlockCount();
      logger.info(`Block publisher started at height ${this.lastBlockHeight}`);
    } catch (error: any) {
      logger.error(`Failed to get initial block height: ${error.message}`);
      this.isRunning = false;
      return;
    }

    // Start polling
    this.pollInterval = setInterval(() => {
      this.checkForNewBlocks();
    }, this.intervalMs);
  }

  /**
   * Stop polling
   */
  stop(): void {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
    this.isRunning = false;
    logger.info('Block publisher stopped');
  }

  /**
   * Check for new blocks
   */
  private async checkForNewBlocks(): Promise<void> {
    try {
      const currentHeight = await this.bitcoinClient.getBlockCount();

      // Check if there are new blocks
      if (currentHeight > this.lastBlockHeight) {
        // Process each new block
        for (let height = this.lastBlockHeight + 1; height <= currentHeight; height++) {
          await this.publishBlock(height);
        }

        this.lastBlockHeight = currentHeight;
      }
    } catch (error: any) {
      logger.error(`Error checking for new blocks: ${error.message}`);
    }
  }

  /**
   * Publish a block event
   */
  private async publishBlock(height: number): Promise<void> {
    try {
      const blockHash = await this.bitcoinClient.getBlockHash(height);
      const block = await this.bitcoinClient.getBlock(blockHash);

      // Create block event content
      const content = JSON.stringify({
        height: block.height,
        hash: block.hash,
        time: block.time,
        size: block.size,
        nTx: block.nTx,
        difficulty: block.difficulty,
        previousblockhash: block.previousblockhash,
      });

      // Create tags
      const tags = [
        ['block', block.hash],
        ['height', block.height.toString()],
        ['time', block.time.toString()],
        ['nTx', block.nTx.toString()],
      ];

      if (block.previousblockhash) {
        tags.push(['prev', block.previousblockhash]);
      }

      // Create and publish event
      const event = createEvent(
        this.relayPubkey,
        BitcoinEventKind.NEW_BLOCK,
        content,
        tags
      );

      this.relay.publishEvent(event);

      logger.info(
        `Published block ${height} (${block.hash.slice(0, 8)}...) with ${block.nTx} transactions`
      );
    } catch (error: any) {
      logger.error(`Error publishing block ${height}: ${error.message}`);
    }
  }

  /**
   * Manually trigger block publication
   */
  async publishBlockNow(height: number): Promise<void> {
    await this.publishBlock(height);
  }
}

export default BlockPublisher;
