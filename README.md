# Nostr Bitcoin Bridge

A lightweight Nostr relay server that bridges Bitcoin Core node data to the Nostr protocol, enabling real-time blockchain and mempool data distribution through decentralized social feeds.

## Overview

This service connects directly to a Bitcoin Core node, fetches blockchain and mempool data, and publishes relevant information through the Nostr protocol as standardized events. It acts as a reliable bridge between on-chain Bitcoin data and real-time Nostr feeds.

## Features

- **Bitcoin Core Integration**: Direct RPC connection to Bitcoin Core node
- **Real-time Data Publishing**: Publishes blocks, transactions, and mempool updates as Nostr events
- **Nostr Relay**: Full NIP-01 compliant relay implementation with WebSocket support
- **Event Storage**: In-memory event storage with configurable retention
- **Configurable Publishing**: Fine-grained control over what data to publish
- **Lightweight**: Minimal dependencies, optimized for performance
- **Docker Support**: Easy deployment with Docker and docker-compose

## Published Event Types

The bridge publishes the following Bitcoin data as Nostr events:

| Event Kind | Description | Content |
|-----------|-------------|---------|
| `30001` | New Block | Block height, hash, timestamp, size, transaction count |
| `30002` | Transaction Confirmed | Transaction ID, block height, confirmations |
| `30003` | Mempool Update | Transaction ID, fee rate, size, inputs/outputs |
| `30004` | Fee Estimates | Current fee estimates for different confirmation targets |

All events are signed and include relevant tags for efficient querying.

## Requirements

- Node.js >= 18.0.0
- Bitcoin Core node with RPC enabled
- (Optional) Docker and docker-compose

## Installation

### Using npm

```bash
# Clone the repository
git clone <repository-url>
cd nostr-server-bitcoin-integration

# Install dependencies
npm install

# Copy environment configuration
cp .env.example .env

# Edit .env with your Bitcoin Core RPC credentials
nano .env

# Build the project
npm run build

# Start the server
npm start
```

### Using Docker

```bash
# Clone the repository
git clone <repository-url>
cd nostr-server-bitcoin-integration

# Copy environment configuration
cp .env.example .env

# Edit .env with your configuration
nano .env

# Build and start with docker-compose
docker-compose up -d
```

## Configuration

Configure the service by editing the `.env` file:

### Nostr Relay Settings

```env
PORT=8080                           # WebSocket server port
RELAY_NAME="Bitcoin Nostr Bridge"   # Relay name (NIP-11)
RELAY_DESCRIPTION="..."             # Relay description
RELAY_CONTACT="admin@example.com"   # Contact email
```

### Bitcoin Core RPC

```env
BITCOIN_RPC_HOST=localhost          # Bitcoin Core host
BITCOIN_RPC_PORT=8332              # RPC port (8332 mainnet, 18332 testnet)
BITCOIN_RPC_USER=bitcoinrpc        # RPC username
BITCOIN_RPC_PASSWORD=yourpassword  # RPC password
```

### Publishing Options

```env
PUBLISH_BLOCKS=true                # Publish new block events
PUBLISH_TRANSACTIONS=true          # Publish transaction events
PUBLISH_MEMPOOL=true              # Publish mempool updates
MEMPOOL_POLL_INTERVAL=10000       # Mempool polling interval (ms)
BLOCK_POLL_INTERVAL=5000          # Block polling interval (ms)
```

## Bitcoin Core Setup

Your Bitcoin Core node must have RPC enabled. Add these lines to your `bitcoin.conf`:

```conf
# RPC Settings
server=1
rpcuser=bitcoinrpc
rpcpassword=your_secure_password_here
rpcallowip=127.0.0.1

# Optional: Enable transaction index for full transaction queries
txindex=1
```

Restart Bitcoin Core after making changes to `bitcoin.conf`.

## Usage

### Starting the Server

Development mode with auto-reload:
```bash
npm run dev
```

Production mode:
```bash
npm run build
npm start
```

### Connecting as a Nostr Client

Connect to the relay using any Nostr client that supports custom relays:

```javascript
// Example using nostr-tools
import { relayInit } from 'nostr-tools'

const relay = relayInit('ws://localhost:8080')
await relay.connect()

// Subscribe to new block events
const sub = relay.sub([
  {
    kinds: [30001],  // New blocks
    limit: 10
  }
])

sub.on('event', event => {
  console.log('New block:', event)
})
```

### Querying Events

Subscribe to specific event types using Nostr REQ messages:

```javascript
// Get recent blocks
{
  kinds: [30001],
  limit: 20
}

// Get mempool updates for specific transaction
{
  kinds: [30003],
  '#txid': ['<transaction-id>']
}

// Get fee estimates
{
  kinds: [30004],
  limit: 1
}
```

## API Endpoints

### WebSocket (Nostr Protocol)

- **Endpoint**: `ws://localhost:8080`
- **Protocol**: Nostr NIP-01
- **Messages**: Standard Nostr message format

### HTTP (Optional)

- `GET /` - Relay information (NIP-11)
- `GET /health` - Health check endpoint

## Architecture

```
┌─────────────────┐         ┌──────────────────┐
│  Bitcoin Core   │◄────────│  Bitcoin RPC     │
│     Node        │  RPC    │     Client       │
└─────────────────┘         └────────┬─────────┘
                                     │
                            ┌────────▼─────────┐
                            │  Event Publisher │
                            │   - Blocks       │
                            │   - Transactions │
                            │   - Mempool      │
                            └────────┬─────────┘
                                     │
                            ┌────────▼─────────┐
                            │  Event Storage   │
                            │  (In-Memory)     │
                            └────────┬─────────┘
                                     │
                            ┌────────▼─────────┐
                            │  Nostr Relay     │
                            │  (WebSocket)     │
                            └────────┬─────────┘
                                     │
                            ┌────────▼─────────┐
                            │ Nostr Clients    │
                            └──────────────────┘
```

## Development

### Running Tests

```bash
npm test
```

### Linting

```bash
npm run lint
```

### Formatting

```bash
npm run format
```

### Project Structure

```
nostr-server-bitcoin-integration/
├── src/
│   ├── index.ts              # Application entry point
│   ├── config/
│   │   └── config.ts         # Configuration management
│   ├── bitcoin/
│   │   ├── rpc-client.ts     # Bitcoin Core RPC client
│   │   └── types.ts          # Bitcoin data types
│   ├── nostr/
│   │   ├── relay.ts          # Nostr relay implementation
│   │   ├── event-store.ts    # Event storage and queries
│   │   ├── types.ts          # Nostr event types
│   │   └── utils.ts          # Nostr utilities
│   ├── publishers/
│   │   ├── block-publisher.ts      # Block event publisher
│   │   ├── transaction-publisher.ts # Transaction event publisher
│   │   └── mempool-publisher.ts    # Mempool event publisher
│   └── utils/
│       └── logger.ts         # Logging utility
├── tests/
│   └── ...                   # Test files
├── .env.example              # Example environment configuration
├── .gitignore
├── docker-compose.yml        # Docker composition
├── Dockerfile                # Docker image definition
├── package.json
├── tsconfig.json
└── README.md
```

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

MIT License - see LICENSE file for details

## Security

- Never commit your `.env` file or expose Bitcoin Core RPC credentials
- Use strong RPC passwords for Bitcoin Core
- Consider using authentication for the Nostr relay in production
- Run Bitcoin Core and this service on trusted networks

## Support

For issues and questions, please open an issue on GitHub.

## Roadmap

- [ ] PostgreSQL/Redis support for event storage
- [ ] Authentication and authorization (NIP-42)
- [ ] Rate limiting and spam prevention
- [ ] Custom event kinds for advanced Bitcoin data
- [ ] Lightning Network integration
- [ ] Metrics and monitoring
- [ ] Multi-node support (load balancing)
