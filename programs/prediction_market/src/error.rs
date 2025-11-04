use anchor_lang::prelude::*;

#[error_code]
pub enum PredictionMarketError {
    #[msg("Invalid settlement deadline")]
    InvalidSettlementDeadline,
    #[msg("Market already settled")]
    MarketAlreadySettled,
    #[msg("Market has expired")]
    MarketExpired,
    #[msg("Invalid amount")]
    InvalidAmount,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Math underflow")]
    MathUnderflow,
    #[msg("Market is not settled yet")]
    MarketNotSettled,
    #[msg("No redeemable tokens for voided market")]
    NoRedeemableTokens,
    #[msg("No winning tokens to claim")]
    NoWinningTokens,
}
