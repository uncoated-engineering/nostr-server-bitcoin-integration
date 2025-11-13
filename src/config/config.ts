import dotenv from 'dotenv';
import path from 'path';

// Load environment variables from .env file
dotenv.config({ path: path.join(process.cwd(), '.env') });

export interface Config {
  // Nostr Relay Configuration
  port: number;
  relayName: string;
  relayDescription: string;
  relayPubkey: string;
  relayContact: string;

  // Bitcoin Core RPC Configuration
  bitcoinRpc: {
    host: string;
    port: number;
    user: string;
    password: string;
    timeout: number;
  };

  // Publishing Configuration
  publishing: {
    blocks: boolean;
    transactions: boolean;
    mempool: boolean;
    mempoolPollInterval: number;
    blockPollInterval: number;
  };

  // Storage Configuration
  storage: {
    maxEventsInMemory: number;
    eventRetentionHours: number;
  };

  // Logging
  logging: {
    level: string;
    file: string;
  };
}

function getEnvVar(key: string, defaultValue: string): string {
  return process.env[key] || defaultValue;
}

function getEnvVarAsNumber(key: string, defaultValue: number): number {
  const value = process.env[key];
  return value ? parseInt(value, 10) : defaultValue;
}

function getEnvVarAsBoolean(key: string, defaultValue: boolean): boolean {
  const value = process.env[key];
  if (!value) return defaultValue;
  return value.toLowerCase() === 'true' || value === '1';
}

const config: Config = {
  port: getEnvVarAsNumber('PORT', 8080),
  relayName: getEnvVar('RELAY_NAME', 'Bitcoin Nostr Bridge'),
  relayDescription: getEnvVar(
    'RELAY_DESCRIPTION',
    'A Nostr relay that publishes Bitcoin blockchain and mempool data'
  ),
  relayPubkey: getEnvVar('RELAY_PUBKEY', ''),
  relayContact: getEnvVar('RELAY_CONTACT', ''),

  bitcoinRpc: {
    host: getEnvVar('BITCOIN_RPC_HOST', 'localhost'),
    port: getEnvVarAsNumber('BITCOIN_RPC_PORT', 8332),
    user: getEnvVar('BITCOIN_RPC_USER', 'bitcoinrpc'),
    password: getEnvVar('BITCOIN_RPC_PASSWORD', ''),
    timeout: getEnvVarAsNumber('BITCOIN_RPC_TIMEOUT', 30000),
  },

  publishing: {
    blocks: getEnvVarAsBoolean('PUBLISH_BLOCKS', true),
    transactions: getEnvVarAsBoolean('PUBLISH_TRANSACTIONS', true),
    mempool: getEnvVarAsBoolean('PUBLISH_MEMPOOL', true),
    mempoolPollInterval: getEnvVarAsNumber('MEMPOOL_POLL_INTERVAL', 10000),
    blockPollInterval: getEnvVarAsNumber('BLOCK_POLL_INTERVAL', 5000),
  },

  storage: {
    maxEventsInMemory: getEnvVarAsNumber('MAX_EVENTS_IN_MEMORY', 10000),
    eventRetentionHours: getEnvVarAsNumber('EVENT_RETENTION_HOURS', 168), // 7 days
  },

  logging: {
    level: getEnvVar('LOG_LEVEL', 'info'),
    file: getEnvVar('LOG_FILE', './logs/nostr-bridge.log'),
  },
};

// Validate required configuration
if (!config.bitcoinRpc.password) {
  throw new Error('BITCOIN_RPC_PASSWORD is required in .env file');
}

export default config;
