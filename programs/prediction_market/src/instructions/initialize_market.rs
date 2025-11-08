use crate::error::PredictionMarketError;
use crate::state::Market;
use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

#[derive(Accounts)]
#[instruction(market_id: u32)]
pub struct InitializeMarket<'info> {
    #[account(
        init,
        payer = authority,
        space = 8 + Market::INIT_SPACE,
        seeds = [b"market", market_id.to_le_bytes().as_ref()],
        bump
    )]
    pub market: Account<'info, Market>,

    #[account(mut)]
    pub authority: Signer<'info>,

    pub collateral_mint: Account<'info, Mint>,

    #[account(
        init,
        payer = authority,
        token::mint = collateral_mint,
        token::authority = market,
        seeds = [b"vault", market_id.to_le_bytes().as_ref()],
        bump
    )]
    pub collateral_vault: Account<'info, TokenAccount>,

    #[account(
        init,
        payer = authority,
        mint::decimals = 6,
        mint::authority = market,
        seeds = [b"outcome_a", market_id.to_le_bytes().as_ref()],
        bump
    )]
    pub outcome_a_mint: Account<'info, Mint>,

    #[account(
        init,
        payer = authority,
        mint::decimals = 6,
        mint::authority = market,
        seeds = [b"outcome_b", market_id.to_le_bytes().as_ref()],
        bump
    )]
    pub outcome_b_mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

impl<'info> InitializeMarket<'info> {
    pub fn initialize_market(
        &mut self,
        market_id: u32,
        settlement_deadline: i64,
        bumps: &InitializeMarketBumps,
    ) -> Result<()> {
        require!(
            settlement_deadline > Clock::get()?.unix_timestamp,
            PredictionMarketError::InvalidSettlementDeadline
        );

        self.market.authority = self.authority.key();
        self.market.market_id = market_id;
        self.market.settlement_deadline = settlement_deadline;
        self.market.outcome_a_mint = self.outcome_a_mint.key();
        self.market.outcome_b_mint = self.outcome_b_mint.key();
        self.market.collateral_mint = self.collateral_mint.key();
        self.market.collateral_vault = self.collateral_vault.key();
        self.market.is_settled = false;
        self.market.winning_outcome = None;
        self.market.total_collateral_locked = 0;
        self.market.bump = bumps.market;

        msg!("Market initialized: {}", self.market.market_id);
        Ok(())
    }
}
