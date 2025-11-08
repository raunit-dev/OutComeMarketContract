use crate::state::{Market, WinningOutcome};
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct SetWinner<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [b"market", market.market_id.to_le_bytes().as_ref()],
        bump = market.bump,
    )]
    pub market: Account<'info, Market>,
}

impl<'info> SetWinner<'info> {
    pub fn set_winning_side(&mut self, admin_outcome: Option<WinningOutcome>) -> Result<()> {
        self.market.winning_outcome = admin_outcome;
        self.market.is_settled = true;
        Ok(())
    }
}
