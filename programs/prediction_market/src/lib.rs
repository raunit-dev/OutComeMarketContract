use anchor_lang::prelude::*;
use anchor_spl::token::{self, Burn, MintTo, Transfer, TransferChecked};
pub mod error;
pub mod instructions;
pub mod state;
use crate::state::WinningOutcome;
use error::PredictionMarketError;
use instructions::*;

declare_id!("BQk7tU6iVTW2v8PPSvM2fNVpaNwVRsYtqWuYwWdz18PS");

#[program]
pub mod prediction_market {
    use super::*;

    pub fn initialize_market(
        ctx: Context<InitializeMarket>,
        market_id: u32,
        settlement_deadline: i64,
    ) -> Result<()> {
        let market = &mut ctx.accounts.market;

        require!(
            settlement_deadline > Clock::get()?.unix_timestamp,
            PredictionMarketError::InvalidSettlementDeadline
        );

        market.authority = ctx.accounts.authority.key();
        market.market_id = market_id;
        market.settlement_deadline = settlement_deadline;
        market.outcome_a_mint = ctx.accounts.outcome_a_mint.key();
        market.outcome_b_mint = ctx.accounts.outcome_b_mint.key();
        market.collateral_mint = ctx.accounts.collateral_mint.key();
        market.collateral_vault = ctx.accounts.collateral_vault.key();
        market.is_settled = false;
        market.winning_outcome = None;
        market.total_collateral_locked = 0;
        market.bump = ctx.bumps.market;

        msg!("Market initialized: {}", market.market_id);
        Ok(())
    }

    pub fn split_tokens(ctx: Context<SplitToken>, amount: u64) -> Result<()> {
        let market = &mut ctx.accounts.market;

        require!(
            !market.is_settled,
            PredictionMarketError::MarketAlreadySettled
        );
        require!(
            Clock::get()?.unix_timestamp < market.settlement_deadline,
            PredictionMarketError::MarketExpired
        );
        require!(amount > 0, PredictionMarketError::InvalidAmount);

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.user_collateral.to_account_info(),
                    to: ctx.accounts.collateral_vault.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            amount,
        )?;

        let market_id_bytes = market.market_id.to_le_bytes();
        let seeds = &[b"market", market_id_bytes.as_ref(), &[market.bump]];
        let signer = &[&seeds[..]];

        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.outcome_a_mint.to_account_info(),
                    to: ctx.accounts.user_outcome_a.to_account_info(),
                    authority: market.to_account_info(),
                },
                signer,
            ),
            amount,
        )?;

        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.outcome_b_mint.to_account_info(),
                    to: ctx.accounts.user_outcome_b.to_account_info(),
                    authority: market.to_account_info(),
                },
                signer,
            ),
            amount,
        )?;

        market.total_collateral_locked = market
            .total_collateral_locked
            .checked_add(amount)
            .ok_or(PredictionMarketError::MathOverflow)?;

        msg!("Minted {} outcome tokens for user", amount);
        Ok(())
    }

    pub fn merge_tokens(ctx: Context<MergeToken>, amount_a: u64, amount_b: u64) -> Result<()> {
        let market = &mut ctx.accounts.market;
        require!(!amount_a > 0, PredictionMarketError::InvalidAmount);
        require!(!amount_b > 0, PredictionMarketError::InvalidAmount);
        require!(
            Clock::get()?.unix_timestamp < market.settlement_deadline,
            PredictionMarketError::MarketExpired
        );
        let burn_amount: u64;
        if amount_a > amount_b {
            burn_amount = amount_b
        } else {
            burn_amount = amount_a
        }

        let market_bump = market.bump;
        let market_id = market.market_id;
        let market_id_bytes = market_id.to_le_bytes();

        let market_signer_seeds = &[b"market", market_id_bytes.as_ref(), &[market_bump]];
        let market_signer = &[&market_signer_seeds[..]];

        token::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.collateral_vault.to_account_info(),
                    mint: ctx.accounts.collateral_mint.to_account_info(),
                    to: ctx.accounts.user_collateral.to_account_info(),
                    authority: ctx.accounts.market.to_account_info(),
                },
                market_signer,
            ),
            burn_amount,
            ctx.accounts.collateral_mint.decimals,
        )?;

        token::burn(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Burn {
                    mint: (ctx.accounts.outcome_a_mint.to_account_info()),
                    from: (ctx.accounts.user_outcome_a.to_account_info()),
                    authority: (ctx.accounts.user.to_account_info()),
                },
            ),
            burn_amount,
        )?;
        token::burn(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Burn {
                    mint: (ctx.accounts.outcome_b_mint.to_account_info()),
                    from: (ctx.accounts.user_outcome_b.to_account_info()),
                    authority: (ctx.accounts.user.to_account_info()),
                },
            ),
            burn_amount,
        )?;

        Ok(())
    }

    pub fn set_winning_side(
        ctx: Context<SetWinner>,
        admin_outcome: Option<WinningOutcome>,
    ) -> Result<()> {
        let market = &mut ctx.accounts.market;
        market.winning_outcome = admin_outcome;
        market.is_settled = true;
        Ok(())
    }

    pub fn claim_rewards(ctx: Context<ClaimRewards>, amount_a: u64, amount_b: u64) -> Result<()> {
        let market = &mut ctx.accounts.market;

        require!(market.is_settled, PredictionMarketError::MarketNotSettled);

        require!(
            amount_a > 0 || amount_b > 0,
            PredictionMarketError::InvalidAmount
        );

        let outcome = market.winning_outcome;
        let mut payout_amount = 0u64;
        let mut burn_outcome_a = false;
        let mut burn_outcome_b = false;

        match outcome {
            Some(WinningOutcome::OutcomeA) => {
                require!(amount_a > 0, PredictionMarketError::NoWinningTokens);
                payout_amount = amount_a;
                burn_outcome_a = true;
            }
            Some(WinningOutcome::OutcomeB) => {
                require!(amount_b > 0, PredictionMarketError::NoWinningTokens);
                payout_amount = amount_b;
                burn_outcome_b = true;
            }
            Some(WinningOutcome::Neither) => {
                let redeemable_pairs = amount_a.min(amount_b);
                require!(
                    redeemable_pairs > 0,
                    PredictionMarketError::NoRedeemableTokens
                );
                payout_amount = redeemable_pairs;
                burn_outcome_a = true;
                burn_outcome_b = true;
            }
            None => {
                return Err(PredictionMarketError::MarketNotSettled.into());
            }
        }

        let market_bump = market.bump;
        let market_id = market.market_id;
        let market_id_bytes = market_id.to_le_bytes();

        let market_signer_seeds = &[b"market", market_id_bytes.as_ref(), &[market_bump]];
        let market_signer = &[&market_signer_seeds[..]];
        let market_authority = market.to_account_info();

        if payout_amount > 0 {
            token::transfer_checked(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    TransferChecked {
                        from: ctx.accounts.collateral_vault.to_account_info(),
                        mint: ctx.accounts.collateral_mint.to_account_info(),
                        to: ctx.accounts.user_collateral.to_account_info(),
                        authority: market_authority,
                    },
                    market_signer,
                ),
                payout_amount,
                ctx.accounts.collateral_mint.decimals,
            )?;

            market.total_collateral_locked = market
                .total_collateral_locked
                .checked_sub(payout_amount)
                .ok_or(PredictionMarketError::MathUnderflow)?;
        }

        if burn_outcome_a && amount_a > 0 {
            let burn_amount = if outcome == Some(WinningOutcome::Neither) {
                amount_a.min(amount_b)
            } else {
                amount_a
            };

            token::burn(
                CpiContext::new(
                    ctx.accounts.token_program.to_account_info(),
                    Burn {
                        mint: ctx.accounts.outcome_a_mint.to_account_info(),
                        from: ctx.accounts.user_outcome_a.to_account_info(),
                        authority: ctx.accounts.user.to_account_info(),
                    },
                ),
                burn_amount,
            )?;
        }

        if burn_outcome_b && amount_b > 0 {
            let burn_amount = if outcome == Some(WinningOutcome::Neither) {
                amount_a.min(amount_b)
            } else {
                amount_b
            };

            token::burn(
                CpiContext::new(
                    ctx.accounts.token_program.to_account_info(),
                    Burn {
                        mint: ctx.accounts.outcome_b_mint.to_account_info(),
                        from: ctx.accounts.user_outcome_b.to_account_info(),
                        authority: ctx.accounts.user.to_account_info(),
                    },
                ),
                burn_amount,
            )?;
        }

        msg!("User claimed {} collateral tokens", payout_amount);
        Ok(())
    }
}
