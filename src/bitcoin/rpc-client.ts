import axios, { AxiosInstance } from 'axios';
import logger from '../utils/logger';
import {
  BlockInfo,
  TransactionInfo,
  MempoolEntry,
  FeeEstimate,
  BlockchainInfo,
  NetworkInfo,
} from './types';

export class BitcoinRPCClient {
  private client: AxiosInstance;
  private requestId: number = 0;

  constructor(
    private host: string,
    private port: number,
    private user: string,
    private password: string,
    private timeout: number = 30000
  ) {
    this.client = axios.create({
      baseURL: `http://${host}:${port}`,
      timeout: this.timeout,
      auth: {
        username: this.user,
        password: this.password,
      },
      headers: {
        'Content-Type': 'application/json',
      },
    });

    logger.info(`Bitcoin RPC client initialized for ${host}:${port}`);
  }

  private async call<T>(method: string, params: any[] = []): Promise<T> {
    try {
      const response = await this.client.post('', {
        jsonrpc: '1.0',
        id: ++this.requestId,
        method,
        params,
      });

      if (response.data.error) {
        throw new Error(
          `RPC Error: ${response.data.error.message} (code: ${response.data.error.code})`
        );
      }

      return response.data.result;
    } catch (error: any) {
      if (error.response) {
        logger.error(
          `Bitcoin RPC error for ${method}: ${error.response.data?.error?.message || error.message}`
        );
      } else {
        logger.error(`Bitcoin RPC connection error for ${method}: ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Test connection to Bitcoin Core
   */
  async testConnection(): Promise<boolean> {
    try {
      await this.getBlockchainInfo();
      logger.info('Bitcoin Core connection successful');
      return true;
    } catch (error) {
      logger.error('Failed to connect to Bitcoin Core');
      return false;
    }
  }

  /**
   * Get blockchain information
   */
  async getBlockchainInfo(): Promise<BlockchainInfo> {
    return this.call<BlockchainInfo>('getblockchaininfo');
  }

  /**
   * Get network information
   */
  async getNetworkInfo(): Promise<NetworkInfo> {
    return this.call<NetworkInfo>('getnetworkinfo');
  }

  /**
   * Get best block hash
   */
  async getBestBlockHash(): Promise<string> {
    return this.call<string>('getbestblockhash');
  }

  /**
   * Get block by hash
   */
  async getBlock(blockhash: string, verbosity: number = 1): Promise<BlockInfo> {
    return this.call<BlockInfo>('getblock', [blockhash, verbosity]);
  }

  /**
   * Get block hash by height
   */
  async getBlockHash(height: number): Promise<string> {
    return this.call<string>('getblockhash', [height]);
  }

  /**
   * Get block count (height)
   */
  async getBlockCount(): Promise<number> {
    return this.call<number>('getblockcount');
  }

  /**
   * Get raw transaction
   */
  async getRawTransaction(txid: string, verbose: boolean = true): Promise<TransactionInfo> {
    return this.call<TransactionInfo>('getrawtransaction', [txid, verbose]);
  }

  /**
   * Get raw mempool (returns array of transaction IDs)
   */
  async getRawMempool(verbose: boolean = false): Promise<string[] | Record<string, MempoolEntry>> {
    return this.call<string[] | Record<string, MempoolEntry>>('getrawmempool', [verbose]);
  }

  /**
   * Get mempool entry for a specific transaction
   */
  async getMempoolEntry(txid: string): Promise<MempoolEntry> {
    return this.call<MempoolEntry>('getmempoolentry', [txid]);
  }

  /**
   * Get mempool info
   */
  async getMempoolInfo(): Promise<any> {
    return this.call<any>('getmempoolinfo');
  }

  /**
   * Estimate smart fee
   * @param confTarget Confirmation target in blocks (1-1008)
   */
  async estimateSmartFee(confTarget: number): Promise<FeeEstimate> {
    return this.call<FeeEstimate>('estimatesmartfee', [confTarget]);
  }

  /**
   * Get multiple fee estimates
   */
  async getFeeEstimates(): Promise<Record<number, FeeEstimate>> {
    const targets = [1, 3, 6, 12, 24, 144]; // blocks
    const estimates: Record<number, FeeEstimate> = {};

    for (const target of targets) {
      try {
        estimates[target] = await this.estimateSmartFee(target);
      } catch (error) {
        logger.warn(`Failed to get fee estimate for ${target} blocks`);
      }
    }

    return estimates;
  }

  /**
   * Get transaction from mempool or blockchain
   */
  async getTransaction(txid: string): Promise<TransactionInfo | null> {
    try {
      return await this.getRawTransaction(txid, true);
    } catch (error) {
      return null;
    }
  }

  /**
   * Check if transaction is in mempool
   */
  async isInMempool(txid: string): Promise<boolean> {
    try {
      await this.getMempoolEntry(txid);
      return true;
    } catch (error) {
      return false;
    }
  }
}

export default BitcoinRPCClient;
