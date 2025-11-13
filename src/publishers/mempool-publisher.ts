import { BitcoinRPCClient } from '../bitcoin/rpc-client';
import { NostrRelay } from '../nostr/relay';
import { BitcoinEventKind } from '../nostr/types';
import { createEvent } from '../nostr/utils';
import logger from '../utils/logger';

export class MempoolPublisher {
  private knownTxids: Set<string> = new Set();
  private pollInterval: NodeJS.Timeout | null = null;
  private isRunning: boolean = false;

  constructor(
    private bitcoinClient: BitcoinRPCClient,
    private relay: NostrRelay,
    private relayPubkey: string,
    private intervalMs: number = 10000
  ) {}

  /**
   * Start polling mempool
   */
  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('Mempool publisher already running');
      return;
    }

    this.isRunning = true;

    // Get initial mempool state
    try {
      const mempool = (await this.bitcoinClient.getRawMempool(false)) as string[];
      this.knownTxids = new Set(mempool);
      logger.info(`Mempool publisher started with ${this.knownTxids.size} transactions`);
    } catch (error: any) {
      logger.error(`Failed to get initial mempool state: ${error.message}`);
      this.isRunning = false;
      return;
    }

    // Start polling
    this.pollInterval = setInterval(() => {
      this.checkMempool();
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
    logger.info('Mempool publisher stopped');
  }

  /**
   * Check for new mempool transactions
   */
  private async checkMempool(): Promise<void> {
    try {
      const currentMempool = (await this.bitcoinClient.getRawMempool(false)) as string[];
      const currentTxids = new Set(currentMempool);

      // Find new transactions
      const newTxids: string[] = [];
      for (const txid of currentTxids) {
        if (!this.knownTxids.has(txid)) {
          newTxids.push(txid);
        }
      }

      // Publish new transactions
      if (newTxids.length > 0) {
        logger.info(`Found ${newTxids.length} new mempool transactions`);

        // Limit to prevent overwhelming the system
        const txidsToPublish = newTxids.slice(0, 50);

        for (const txid of txidsToPublish) {
          await this.publishMempoolTransaction(txid);
        }
      }

      // Update known transactions
      this.knownTxids = currentTxids;

      // Also publish fee estimates periodically (every 10 polls)
      if (Math.random() < 0.1) {
        await this.publishFeeEstimates();
      }
    } catch (error: any) {
      logger.error(`Error checking mempool: ${error.message}`);
    }
  }

  /**
   * Publish a mempool transaction event
   */
  private async publishMempoolTransaction(txid: string): Promise<void> {
    try {
      // Get mempool entry
      const entry = await this.bitcoinClient.getMempoolEntry(txid);
      const tx = await this.bitcoinClient.getRawTransaction(txid, true);

      if (!tx) {
        logger.warn(`Transaction ${txid} not found`);
        return;
      }

      // Calculate fee rate (sat/vB)
      const feeRate = (entry.fee * 100000000) / entry.vsize;

      // Calculate total output value
      const totalOut = tx.vout.reduce((sum, vout) => sum + vout.value, 0);

      // Create mempool transaction event content
      const content = JSON.stringify({
        txid: tx.txid,
        size: tx.size,
        vsize: tx.vsize,
        weight: tx.weight,
        fee: entry.fee,
        fee_rate: feeRate.toFixed(2),
        time: entry.time,
        height: entry.height,
        descendantcount: entry.descendantcount,
        ancestorcount: entry.ancestorcount,
        vin_count: tx.vin.length,
        vout_count: tx.vout.length,
        total_out: totalOut,
      });

      // Create tags
      const tags = [
        ['txid', tx.txid],
        ['fee_rate', feeRate.toFixed(2)],
        ['vsize', entry.vsize.toString()],
        ['time', entry.time.toString()],
      ];

      // Add output addresses as tags
      for (const vout of tx.vout) {
        if (vout.scriptPubKey.address) {
          tags.push(['address', vout.scriptPubKey.address]);
        }
      }

      // Create and publish event
      const event = createEvent(
        this.relayPubkey,
        BitcoinEventKind.MEMPOOL_TRANSACTION,
        content,
        tags
      );

      this.relay.publishEvent(event);

      logger.debug(
        `Published mempool tx ${txid.slice(0, 8)}... (fee rate: ${feeRate.toFixed(2)} sat/vB)`
      );
    } catch (error: any) {
      logger.error(`Error publishing mempool transaction ${txid}: ${error.message}`);
    }
  }

  /**
   * Publish fee estimates
   */
  private async publishFeeEstimates(): Promise<void> {
    try {
      const estimates = await this.bitcoinClient.getFeeEstimates();

      // Create fee estimates event content
      const content = JSON.stringify({
        timestamp: Math.floor(Date.now() / 1000),
        estimates: Object.entries(estimates).map(([blocks, estimate]) => ({
          blocks: parseInt(blocks),
          feerate: estimate.feerate,
          errors: estimate.errors,
        })),
      });

      // Create tags
      const tags = [['type', 'fee_estimates']];

      for (const [blocks, estimate] of Object.entries(estimates)) {
        if (estimate.feerate) {
          tags.push([`fee_${blocks}`, (estimate.feerate * 100000).toFixed(0)]); // Convert to sat/vB
        }
      }

      // Create and publish event
      const event = createEvent(
        this.relayPubkey,
        BitcoinEventKind.FEE_ESTIMATE,
        content,
        tags
      );

      this.relay.publishEvent(event);

      logger.debug('Published fee estimates');
    } catch (error: any) {
      logger.error(`Error publishing fee estimates: ${error.message}`);
    }
  }

  /**
   * Get mempool size
   */
  getMempoolSize(): number {
    return this.knownTxids.size;
  }
}

export default MempoolPublisher;
