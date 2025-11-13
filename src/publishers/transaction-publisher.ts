import { BitcoinRPCClient } from '../bitcoin/rpc-client';
import { NostrRelay } from '../nostr/relay';
import { BitcoinEventKind } from '../nostr/types';
import { createEvent } from '../nostr/utils';
import { TransactionInfo } from '../bitcoin/types';
import logger from '../utils/logger';

export class TransactionPublisher {
  constructor(
    private bitcoinClient: BitcoinRPCClient,
    private relay: NostrRelay,
    private relayPubkey: string
  ) {}

  /**
   * Publish a confirmed transaction event
   */
  async publishConfirmedTransaction(
    txid: string,
    blockHash?: string,
    blockHeight?: number
  ): Promise<void> {
    try {
      const tx = await this.bitcoinClient.getRawTransaction(txid, true);

      if (!tx) {
        logger.warn(`Transaction ${txid} not found`);
        return;
      }

      // Calculate total input and output values
      const totalOut = tx.vout.reduce((sum, vout) => sum + vout.value, 0);

      // Create transaction event content
      const content = JSON.stringify({
        txid: tx.txid,
        size: tx.size,
        vsize: tx.vsize,
        weight: tx.weight,
        version: tx.version,
        locktime: tx.locktime,
        vin_count: tx.vin.length,
        vout_count: tx.vout.length,
        total_out: totalOut,
        blockhash: tx.blockhash || blockHash,
        confirmations: tx.confirmations || 0,
        time: tx.time,
        blocktime: tx.blocktime,
      });

      // Create tags
      const tags = [
        ['txid', tx.txid],
        ['vsize', tx.vsize.toString()],
      ];

      if (tx.blockhash || blockHash) {
        tags.push(['block', tx.blockhash || blockHash!]);
      }

      if (blockHeight !== undefined) {
        tags.push(['height', blockHeight.toString()]);
      }

      if (tx.confirmations !== undefined) {
        tags.push(['confirmations', tx.confirmations.toString()]);
      }

      // Add output addresses as tags
      for (const vout of tx.vout) {
        if (vout.scriptPubKey.address) {
          tags.push(['address', vout.scriptPubKey.address]);
        }
      }

      // Create and publish event
      const event = createEvent(
        this.relayPubkey,
        BitcoinEventKind.TRANSACTION_CONFIRMED,
        content,
        tags
      );

      this.relay.publishEvent(event);

      logger.debug(
        `Published confirmed transaction ${txid.slice(0, 8)}... (${tx.confirmations || 0} confirmations)`
      );
    } catch (error: any) {
      logger.error(`Error publishing transaction ${txid}: ${error.message}`);
    }
  }

  /**
   * Publish multiple transactions from a block
   */
  async publishBlockTransactions(blockHash: string, blockHeight: number): Promise<void> {
    try {
      const block = await this.bitcoinClient.getBlock(blockHash, 2);

      if (!block) {
        logger.warn(`Block ${blockHash} not found`);
        return;
      }

      logger.info(
        `Publishing ${block.nTx} transactions from block ${blockHeight}`
      );

      // Note: In verbosity 2, block.tx contains full transaction objects
      // For large blocks, you might want to limit or sample transactions
      const transactions = (block as any).tx || [];

      for (const tx of transactions.slice(0, 100)) {
        // Limit to first 100 transactions
        await this.publishConfirmedTransaction(
          typeof tx === 'string' ? tx : tx.txid,
          blockHash,
          blockHeight
        );
      }
    } catch (error: any) {
      logger.error(
        `Error publishing block transactions for ${blockHash}: ${error.message}`
      );
    }
  }
}

export default TransactionPublisher;
