#![allow(unexpected_cfgs)]
#[warn(deprecated)]
pub mod error;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use error::*;
pub use instructions::*;
pub use state::*;

declare_id!("BQk7tU6iVTW2v8PPSvM2fNVpaNwVRsYtqWuYwWdz18PS");

#[program]
pub mod prediction_market {
    use super::*;

    pub fn initialize_market(
        ctx: Context<InitializeMarket>,
        market_id: u32,
        settlement_deadline: i64,
    ) -> Result<()> {
        ctx.accounts
            .initialize_market(market_id, settlement_deadline, &ctx.bumps)
    }

    pub fn split_tokens(ctx: Context<SplitToken>, amount: u64) -> Result<()> {
        ctx.accounts.split_tokens(amount)
    }

    pub fn merge_tokens(ctx: Context<MergeToken>, amount_a: u64, amount_b: u64) -> Result<()> {
        ctx.accounts.merge_tokens(amount_a, amount_b)
    }

    pub fn set_winning_side(
        ctx: Context<SetWinner>,
        admin_outcome: Option<WinningOutcome>,
    ) -> Result<()> {
        ctx.accounts.set_winning_side(admin_outcome)
    }

    pub fn claim_rewards(ctx: Context<ClaimRewards>, amount_a: u64, amount_b: u64) -> Result<()> {
        ctx.accounts.claim_rewards(amount_a, amount_b)
    }
}
