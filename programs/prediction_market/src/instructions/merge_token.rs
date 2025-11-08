use crate::error::PredictionMarketError;
use crate::state::Market;
use anchor_lang::prelude::*;
use anchor_spl::token::{self, Burn, Mint, Token, TokenAccount, TransferChecked};

#[derive(Accounts)]
pub struct MergeToken<'info> {
    #[account(
        mut,
        seeds = [b"market", market.market_id.to_le_bytes().as_ref()],
        bump = market.bump
    )]
    pub market: Account<'info, Market>,

    #[account(mut)]
    pub user: Signer<'info>,

    #[account(
        mut,
        constraint = user_collateral.mint == market.collateral_mint,
        constraint = user_collateral.owner == user.key()
    )]
    pub user_collateral: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = collateral_vault.key() == market.collateral_vault
    )]
    pub collateral_vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = collateral_mint.key() == market.collateral_mint
    )]
    pub collateral_mint: Account<'info, Mint>,

    #[account(
        mut,
        constraint = outcome_a_mint.key() == market.outcome_a_mint
    )]
    pub outcome_a_mint: Account<'info, Mint>,

    #[account(
        mut,
        constraint = outcome_b_mint.key() == market.outcome_b_mint
    )]
    pub outcome_b_mint: Account<'info, Mint>,

    #[account(
        mut,
        constraint = user_outcome_a.mint == market.outcome_a_mint,
        constraint = user_outcome_a.owner == user.key()
    )]
    pub user_outcome_a: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = user_outcome_b.mint == market.outcome_b_mint,
        constraint = user_outcome_b.owner == user.key()
    )]
    pub user_outcome_b: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

impl<'info> MergeToken<'info> {
    pub fn merge_tokens(&mut self, amount_a: u64, amount_b: u64) -> Result<()> {
        require!(amount_a > 0, PredictionMarketError::InvalidAmount);
        require!(amount_b > 0, PredictionMarketError::InvalidAmount);
        require!(
            Clock::get()?.unix_timestamp < self.market.settlement_deadline,
            PredictionMarketError::MarketExpired
        );

        let burn_amount: u64 = if amount_a > amount_b {
            amount_b
        } else {
            amount_a
        };

        let market_bump = self.market.bump;
        let market_id = self.market.market_id;
        let market_id_bytes = market_id.to_le_bytes();

        let market_signer_seeds = &[b"market", market_id_bytes.as_ref(), &[market_bump]];
        let market_signer = &[&market_signer_seeds[..]];

        token::transfer_checked(
            CpiContext::new_with_signer(
                self.token_program.to_account_info(),
                TransferChecked {
                    from: self.collateral_vault.to_account_info(),
                    mint: self.collateral_mint.to_account_info(),
                    to: self.user_collateral.to_account_info(),
                    authority: self.market.to_account_info(),
                },
                market_signer,
            ),
            burn_amount,
            self.collateral_mint.decimals,
        )?;

        token::burn(
            CpiContext::new(
                self.token_program.to_account_info(),
                Burn {
                    mint: self.outcome_a_mint.to_account_info(),
                    from: self.user_outcome_a.to_account_info(),
                    authority: self.user.to_account_info(),
                },
            ),
            burn_amount,
        )?;

        token::burn(
            CpiContext::new(
                self.token_program.to_account_info(),
                Burn {
                    mint: self.outcome_b_mint.to_account_info(),
                    from: self.user_outcome_b.to_account_info(),
                    authority: self.user.to_account_info(),
                },
            ),
            burn_amount,
        )?;

        Ok(())
    }
}
