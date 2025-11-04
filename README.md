# Solana Prediction Market

A decentralized binary prediction market built on Solana using the Anchor framework. This protocol enables users to create prediction markets, trade outcome tokens, and settle markets based on real-world events.

## Overview

This prediction market implementation uses a Conditional Token Framework (CTF) similar to Polymarket, where:
- Users deposit collateral to mint equal amounts of both outcome tokens (Outcome A and Outcome B)
- Outcome tokens can be traded on secondary markets
- When the market settles, winning token holders can redeem their tokens 1:1 for collateral
- If the market is voided (Neither outcome), users can redeem matched pairs of both tokens for collateral

## Features

- **Binary Markets**: Create markets with two possible outcomes
- **Token Splitting**: Convert collateral into outcome tokens
- **Token Merging**: Burn matched pairs of outcome tokens to reclaim collateral before settlement
- **Flexible Settlement**: Markets can resolve to Outcome A, Outcome B, or Neither (void)
- **Secure**: Built with Anchor's security features and comprehensive error handling

## Program Architecture

### State Accounts

#### Market Account
```rust
pub struct Market {
    pub authority: Pubkey,              // Market creator/admin
    pub market_id: u32,                 // Unique market identifier
    pub settlement_deadline: i64,       // Unix timestamp for settlement
    pub outcome_a_mint: Pubkey,         // Outcome A token mint
    pub outcome_b_mint: Pubkey,         // Outcome B token mint
    pub collateral_mint: Pubkey,        // Collateral token mint (e.g., USDC)
    pub collateral_vault: Pubkey,       // Vault holding collateral
    pub is_settled: bool,               // Settlement status
    pub winning_outcome: Option<WinningOutcome>, // Final outcome
    pub total_collateral_locked: u64,   // Total collateral in vault
    pub bump: u8,                       // PDA bump seed
    pub vault_bump: u8,                 // Vault PDA bump seed
}
```

#### Winning Outcomes
```rust
pub enum WinningOutcome {
    OutcomeA,  // Outcome A wins
    OutcomeB,  // Outcome B wins
    Neither,   // Market voided (both sides refunded)
}
```

### Instructions

#### 1. Initialize Market
Creates a new prediction market with two outcome tokens.

**Parameters:**
- `market_id`: Unique identifier for the market
- `settlement_deadline`: Unix timestamp after which the market can be settled

**Accounts:**
- `authority`: Market creator (signer, payer)
- `collateral_mint`: Token to use as collateral
- `market`: Market PDA
- `collateral_vault`: Token account to hold collateral
- `outcome_a_mint`: Mint for Outcome A tokens
- `outcome_b_mint`: Mint for Outcome B tokens

**Example:**
```typescript
await program.methods
  .initializeMarket(
    1, // market_id
    new anchor.BN(Date.now() / 1000 + 30 * 24 * 60 * 60) // 30 days from now
  )
  .accounts({
    authority: wallet.publicKey,
    collateralMint: usdcMint,
  })
  .rpc();
```

#### 2. Split Tokens
Convert collateral into equal amounts of both outcome tokens.

**Parameters:**
- `amount`: Amount of collateral to split

**Logic:**
- Transfers collateral from user to vault
- Mints equal amounts of Outcome A and Outcome B tokens to user

**Example:**
```typescript
await program.methods
  .splitTokens(new anchor.BN(1_000_000)) // 1 USDC (6 decimals)
  .accountsPartial({
    user: user.publicKey,
    userCollateral: userUsdcAccount,
    collateralVault: vaultPda,
    outcomeAMint: outcomeAMint,
    outcomeBMint: outcomeBMint,
    userOutcomeA: userOutcomeAAccount,
    userOutcomeB: userOutcomeBAccount,
    market: marketPda,
  })
  .signers([user])
  .rpc();
```

#### 3. Merge Tokens
Burn matched pairs of outcome tokens to reclaim collateral (before settlement).

**Parameters:**
- `amount_a`: Amount of Outcome A tokens to burn
- `amount_b`: Amount of Outcome B tokens to burn

**Logic:**
- Burns the minimum of `amount_a` and `amount_b` from both token accounts
- Returns equivalent collateral to user

**Example:**
```typescript
await program.methods
  .mergeTokens(
    new anchor.BN(500_000), // 0.5 Outcome A
    new anchor.BN(500_000)  // 0.5 Outcome B
  )
  .accountsPartial({
    user: user.publicKey,
    userCollateral: userUsdcAccount,
    collateralVault: vaultPda,
    collateralMint: usdcMint,
    outcomeAMint: outcomeAMint,
    outcomeBMint: outcomeBMint,
    userOutcomeA: userOutcomeAAccount,
    userOutcomeB: userOutcomeBAccount,
    market: marketPda,
  })
  .signers([user])
  .rpc();
```

#### 4. Set Winning Side
Settles the market by declaring the winning outcome (admin only).

**Parameters:**
- `admin_outcome`: The winning outcome (`OutcomeA`, `OutcomeB`, or `Neither`)

**Example:**
```typescript
await program.methods
  .setWinningSide({ outcomeA: {} })
  .accountsPartial({
    authority: authority.publicKey,
    market: marketPda,
  })
  .signers([authority])
  .rpc();
```

#### 5. Claim Rewards
Redeem winning tokens for collateral after settlement.

**Parameters:**
- `amount_a`: Amount of Outcome A tokens to redeem
- `amount_b`: Amount of Outcome B tokens to redeem

**Redemption Logic:**
- **Outcome A wins**: Redeem Outcome A tokens 1:1 for collateral
- **Outcome B wins**: Redeem Outcome B tokens 1:1 for collateral
- **Neither wins**: Redeem matched pairs of both tokens 1:1 for collateral

**Example:**
```typescript
// If Outcome A won
await program.methods
  .claimRewards(
    new anchor.BN(1_000_000), // 1 Outcome A token
    new anchor.BN(0)
  )
  .accountsPartial({
    user: user.publicKey,
    userCollateral: userUsdcAccount,
    collateralVault: vaultPda,
    collateralMint: usdcMint,
    outcomeAMint: outcomeAMint,
    outcomeBMint: outcomeBMint,
    userOutcomeA: userOutcomeAAccount,
    userOutcomeB: userOutcomeBAccount,
    market: marketPda,
  })
  .signers([user])
  .rpc();
```

## Error Codes

| Code | Error | Description |
|------|-------|-------------|
| 6000 | InvalidSettlementDeadline | Settlement deadline must be in the future |
| 6001 | MarketAlreadySettled | Cannot perform action on settled market |
| 6002 | MarketExpired | Market has passed settlement deadline |
| 6003 | InvalidAmount | Amount must be greater than zero |
| 6004 | MathOverflow | Arithmetic overflow occurred |
| 6005 | MathUnderflow | Arithmetic underflow occurred |
| 6006 | MarketNotSettled | Market must be settled before claiming |
| 6007 | NoRedeemableTokens | No matched pairs available for redemption |
| 6008 | NoWinningTokens | User has no winning tokens to claim |

## PDA Seeds

| Account | Seeds |
|---------|-------|
| Market | `["market", market_id.to_le_bytes()]` |
| Collateral Vault | `["vault", market_id.to_le_bytes()]` |
| Outcome A Mint | `["outcome_a", market_id.to_le_bytes()]` |
| Outcome B Mint | `["outcome_b", market_id.to_le_bytes()]` |

## Getting Started

### Prerequisites

- Rust 1.70+
- Solana CLI 1.18+
- Anchor 0.31.1
- Node.js 16+
- Yarn

### Installation

1. Clone the repository:
```bash
git clone https://github.com/yourusername/sol-prediction-market.git
cd sol-prediction-market
```

2. Install dependencies:
```bash
yarn install
```

3. Build the program:
```bash
anchor build
```

4. Get the program ID:
```bash
solana address -k target/deploy/prediction_market-keypair.json
```

5. Update the program ID in:
   - `Anchor.toml`
   - `programs/prediction_market/src/lib.rs` (in `declare_id!()`)

6. Rebuild after updating program ID:
```bash
anchor build
```

### Testing

Start a local validator:
```bash
solana-test-validator
```

Run the test suite:
```bash
anchor test --skip-local-validator
```

Or run tests with a fresh validator:
```bash
anchor test
```

### Test Coverage

The test suite includes:
- ✅ Market initialization
- ✅ Token splitting (collateral → outcome tokens)
- ✅ Token merging (outcome tokens → collateral)
- ✅ Market settlement (all three outcomes)
- ✅ Reward claiming for Outcome A winners
- ✅ Reward claiming for Outcome B winners
- ✅ Reward claiming for voided markets (Neither outcome)

## Deployment

### Devnet Deployment

1. Configure Solana CLI for devnet:
```bash
solana config set --url devnet
```

2. Airdrop SOL for deployment:
```bash
solana airdrop 2
```

3. Deploy the program:
```bash
anchor deploy
```

4. Update `Anchor.toml` cluster setting to `devnet`.

### Mainnet Deployment

⚠️ **Warning**: Ensure thorough testing and security audits before mainnet deployment.

1. Configure for mainnet:
```bash
solana config set --url mainnet-beta
```

2. Deploy:
```bash
anchor deploy
```

## Usage Examples

### Creating a Market

```typescript
import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { PredictionMarket } from "../target/types/prediction_market";

const provider = anchor.AnchorProvider.env();
const program = anchor.workspace.predictionMarket as Program<PredictionMarket>;

// Create market with 30-day settlement
const marketId = 1;
const settlementDeadline = Math.floor(Date.now() / 1000) + (30 * 24 * 60 * 60);

await program.methods
  .initializeMarket(marketId, new anchor.BN(settlementDeadline))
  .accounts({
    authority: provider.wallet.publicKey,
    collateralMint: usdcMintAddress,
  })
  .rpc();
```

### Trading Flow

```typescript
// 1. User deposits 100 USDC and gets 100 YES + 100 NO tokens
await program.methods
  .splitTokens(new anchor.BN(100_000_000))
  .accountsPartial({ /* accounts */ })
  .rpc();

// 2. User trades tokens on secondary market (not included in this contract)

// 3. Market settles - admin declares winner
await program.methods
  .setWinningSide({ outcomeA: {} })
  .accountsPartial({ /* accounts */ })
  .rpc();

// 4. Winner claims 1:1 collateral for winning tokens
await program.methods
  .claimRewards(new anchor.BN(100_000_000), new anchor.BN(0))
  .accountsPartial({ /* accounts */ })
  .rpc();
```

## Security Considerations

- **Authority Control**: Only the market authority can settle markets
- **Timestamp Validation**: Settlement deadline must be in the future
- **Overflow Protection**: All math operations use checked arithmetic
- **Market State**: Actions are restricted based on settlement status
- **Token Validation**: All token accounts are validated against market PDAs

## Limitations & Future Improvements

### Current Limitations
- Manual settlement by authority (no oracle integration)
- Binary markets only (two outcomes)
- No automated market maker (AMM) for trading
- No fees or revenue mechanism

### Potential Enhancements
- [ ] Oracle integration for automatic settlement
- [ ] Multi-outcome markets (more than 2 options)
- [ ] Built-in AMM for trading outcome tokens
- [ ] Fee collection mechanism
- [ ] Market creation fees
- [ ] Permissionless market creation
- [ ] Market resolution disputes/appeals
- [ ] Time-weighted average price (TWAP) oracles
- [ ] Cross-chain collateral support

## License

ISC

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## Acknowledgments

- Built with [Anchor Framework](https://www.anchor-lang.com/)
- Inspired by [Polymarket](https://polymarket.com/) and Gnosis Conditional Tokens
- Uses Solana's SPL Token program

## Contact

For questions or support, please open an issue on GitHub.

---

**⚠️ Disclaimer**: This is experimental software. Use at your own risk. Not audited for production use.
