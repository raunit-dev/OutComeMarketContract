import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";

import { PredictionMarket } from "../target/types/prediction_market";
import { PublicKey, SystemProgram, Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { createMint, getAccount, getAssociatedTokenAddress, getOrCreateAssociatedTokenAccount, mintTo, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { expect } from "chai";

describe("prediction_market", () => {
  // Configure the client to use the local cluster with confirmed commitment.
  const envProvider = anchor.AnchorProvider.env();
  const provider = new anchor.AnchorProvider(envProvider.connection, envProvider.wallet, {
    commitment: "confirmed",
    preflightCommitment: "confirmed",
  });
  anchor.setProvider(provider);

  const program = anchor.workspace.predictionMarket as Program<PredictionMarket>;
  let marketPda: PublicKey;
  let vaultPda: PublicKey;
  let outcomeAMint: PublicKey;
  let outcomeBMint: PublicKey;
  let authority: Keypair;
  let user: Keypair;
  let collateralMint: PublicKey;
  user = Keypair.generate();

  it("Is initialized!", async () => {
    const provider = anchor.getProvider();
    authority = Keypair.generate();
    const airdropTx = await provider.connection.requestAirdrop(authority.publicKey, 10 * LAMPORTS_PER_SOL);

    while (1) {
      const balance = await provider.connection.getBalance(authority.publicKey);
      if (balance > 0) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    const marketId = 1;
    const marketIdLe = Buffer.from([1, 0, 0, 0])
    vaultPda = PublicKey.findProgramAddressSync([Buffer.from("vault"), marketIdLe], program.programId)[0];
    outcomeAMint = PublicKey.findProgramAddressSync([Buffer.from("outcome_a"), marketIdLe], program.programId)[0];
    outcomeBMint = PublicKey.findProgramAddressSync([Buffer.from("outcome_b"), marketIdLe], program.programId)[0];
    marketPda = PublicKey.findProgramAddressSync([Buffer.from("market"), marketIdLe], program.programId)[0];

    collateralMint = await createMint(provider.connection, authority, authority.publicKey, null, 6);
    const mintAccount = await provider.connection.getAccountInfo(collateralMint);
    if (!mintAccount) {
      throw new Error("Mint account not found");
    }

    await new Promise((resolve) => setTimeout(resolve, 20000));
    // Add your test here.
    const tx = await program.methods.initializeMarket(1, new anchor.BN(new Date().getTime() + 1000 * 60 * 60 * 24 * 30))
      .accounts({
        authority: provider.wallet.publicKey,
        collateralMint: collateralMint,
      })
      .rpc();
    console.log(tx);
    const txInfo = await provider.connection.getTransaction(tx, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    console.log(txInfo);

    const market = await anchor.workspace.predictionMarket.account.market.fetchNullable(marketPda);
    expect(market).to.not.be.null;
    expect(market?.marketId).to.equal(marketId);
    expect(market?.authority.toString()).to.equal(provider.wallet.publicKey.toString());
    expect(market?.collateralMint.toString()).to.equal(collateralMint.toString());
    expect(market?.collateralVault.toString()).to.equal(vaultPda.toString());
    expect(market?.outcomeAMint.toString()).to.equal(outcomeAMint.toString());
    expect(market?.outcomeBMint.toString()).to.equal(outcomeBMint.toString());
    expect(market?.isSettled).to.be.false;
  });

  it("Can split tokens", async () => {
    const airdropTx = await provider.connection.requestAirdrop(user.publicKey, 10 * LAMPORTS_PER_SOL);
    while (1) {
      const balance = await provider.connection.getBalance(user.publicKey);
      if (balance > 0) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    // MINT 1 USDC TO USER
    const userCollateralAccount = await getOrCreateAssociatedTokenAccount(provider.connection, user, collateralMint, user.publicKey);
    const userOutcomeAAccount = await getOrCreateAssociatedTokenAccount(provider.connection, user, outcomeAMint, user.publicKey);
    const userOutcomeBAccount = await getOrCreateAssociatedTokenAccount(provider.connection, user, outcomeBMint, user.publicKey);
    const mintTokenTx = await mintTo(
      provider.connection,
      authority,
      collateralMint,
      userCollateralAccount.address,
      authority,
      5000000
    );
    await new Promise((resolve) => setTimeout(resolve, 20000));

    const tx = await program.methods.splitTokens(new anchor.BN(1000000))
      .accountsPartial({
        user: user.publicKey,
        userCollateral: userCollateralAccount.address,
        collateralVault: vaultPda,
        outcomeAMint: outcomeAMint,
        outcomeBMint: outcomeBMint,
        userOutcomeA: userOutcomeAAccount.address,
        userOutcomeB: userOutcomeBAccount.address,
        market: marketPda,
      })
      .signers([user])
      .rpc();

    const vaultUsdcBalance = await provider.connection.getTokenAccountBalance(vaultPda);
    expect(vaultUsdcBalance.value.amount.toString()).to.equal("1000000");
    const outcomeABalance = await provider.connection.getTokenAccountBalance(userOutcomeAAccount.address);
    expect(outcomeABalance.value.amount.toString()).to.equal("1000000");
    const outcomeBBalance = await provider.connection.getTokenAccountBalance(userOutcomeBAccount.address);
    expect(outcomeBBalance.value.amount.toString()).to.equal("1000000");
  });

  it("Merge tokens", async () => {
    const airdropTx = await provider.connection.requestAirdrop(user.publicKey, 10 * LAMPORTS_PER_SOL);
    while (1) {
      const balance = await provider.connection.getBalance(user.publicKey);
      if (balance > 0) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    // MINT 1 USDC TO USER
    const userCollateralAccount = await getOrCreateAssociatedTokenAccount(provider.connection, user, collateralMint, user.publicKey);
    const userOutcomeAAccount = await getOrCreateAssociatedTokenAccount(provider.connection, user, outcomeAMint, user.publicKey);
    const userOutcomeBAccount = await getOrCreateAssociatedTokenAccount(provider.connection, user, outcomeBMint, user.publicKey);
    const mintTokenTx3 = await mintTo(
      provider.connection,
      authority,
      collateralMint,
      userCollateralAccount.address,
      authority,
      4000000
    );
    await new Promise((resolve) => setTimeout(resolve, 20000));

    const tx = await program.methods.mergeTokens(new anchor.BN(1000000), new anchor.BN(1000000))
      .accountsPartial({
        user: user.publicKey,
        userCollateral: userCollateralAccount.address,
        collateralVault: vaultPda,
        collateralMint: collateralMint,
        outcomeAMint: outcomeAMint,
        outcomeBMint: outcomeBMint,
        userOutcomeA: userOutcomeAAccount.address,
        userOutcomeB: userOutcomeBAccount.address,
        market: marketPda,
      })
      .signers([user])
      .rpc();
  });

  it("Split more tokens before settling", async () => {
    // Split more tokens so we have some to claim after settlement
    const userCollateralAccount = await getOrCreateAssociatedTokenAccount(provider.connection, user, collateralMint, user.publicKey);
    const userOutcomeAAccount = await getOrCreateAssociatedTokenAccount(provider.connection, user, outcomeAMint, user.publicKey);
    const userOutcomeBAccount = await getOrCreateAssociatedTokenAccount(provider.connection, user, outcomeBMint, user.publicKey);

    await program.methods.splitTokens(new anchor.BN(1000000))
      .accountsPartial({
        user: user.publicKey,
        userCollateral: userCollateralAccount.address,
        collateralVault: vaultPda,
        outcomeAMint: outcomeAMint,
        outcomeBMint: outcomeBMint,
        userOutcomeA: userOutcomeAAccount.address,
        userOutcomeB: userOutcomeBAccount.address,
        market: marketPda,
      })
      .signers([user])
      .rpc();

    await new Promise((resolve) => setTimeout(resolve, 5000));

    const outcomeABalance = await provider.connection.getTokenAccountBalance(userOutcomeAAccount.address);
    expect(parseInt(outcomeABalance.value.amount)).to.be.greaterThan(0);
  });

  it("Set winning side - Outcome A", async () => {
    // Set outcome A as winner
    await program.methods.setWinningSide({ outcomeA: {} })
      .accountsPartial({
        authority: provider.wallet.publicKey,
        market: marketPda,
      })
      .rpc();

    await new Promise((resolve) => setTimeout(resolve, 5000));

    // Verify market is settled
    const market = await program.account.market.fetch(marketPda);
    expect(market.isSettled).to.be.true;
    expect(market.winningOutcome).to.deep.equal({ outcomeA: {} });
  });

  it("Claim rewards - Outcome A winner", async () => {
    const userCollateralAccount = await getOrCreateAssociatedTokenAccount(provider.connection, user, collateralMint, user.publicKey);
    const userOutcomeAAccount = await getOrCreateAssociatedTokenAccount(provider.connection, user, outcomeAMint, user.publicKey);
    const userOutcomeBAccount = await getOrCreateAssociatedTokenAccount(provider.connection, user, outcomeBMint, user.publicKey);

    // Get balances before claim
    const outcomeABalanceBefore = await provider.connection.getTokenAccountBalance(userOutcomeAAccount.address);
    const collateralBalanceBefore = await provider.connection.getTokenAccountBalance(userCollateralAccount.address);

    console.log("Outcome A balance before:", outcomeABalanceBefore.value.amount);
    console.log("Collateral balance before:", collateralBalanceBefore.value.amount);

    // Ensure we have tokens to claim
    expect(parseInt(outcomeABalanceBefore.value.amount)).to.be.greaterThan(0);

    // Claim rewards with outcome A tokens (the winning tokens)
    await program.methods.claimRewards(
      new anchor.BN(outcomeABalanceBefore.value.amount), // amount_a - should receive payout
      new anchor.BN(0) // amount_b
    )
      .accountsPartial({
        user: user.publicKey,
        userCollateral: userCollateralAccount.address,
        collateralVault: vaultPda,
        collateralMint: collateralMint,
        outcomeAMint: outcomeAMint,
        outcomeBMint: outcomeBMint,
        userOutcomeA: userOutcomeAAccount.address,
        userOutcomeB: userOutcomeBAccount.address,
        market: marketPda,
      })
      .signers([user])
      .rpc();

    await new Promise((resolve) => setTimeout(resolve, 5000));

    // Check outcome A tokens were burned
    const outcomeABalanceAfter = await provider.connection.getTokenAccountBalance(userOutcomeAAccount.address);
    expect(outcomeABalanceAfter.value.amount).to.equal("0");

    // Check collateral was received
    const collateralBalanceAfter = await provider.connection.getTokenAccountBalance(userCollateralAccount.address);
    const expectedCollateral = parseInt(collateralBalanceBefore.value.amount) + parseInt(outcomeABalanceBefore.value.amount);
    expect(collateralBalanceAfter.value.amount).to.equal(expectedCollateral.toString());
  });

  describe("Set winning side and claim rewards - Outcome B", () => {
    let marketPda2: PublicKey;
    let vaultPda2: PublicKey;
    let outcomeAMint2: PublicKey;
    let outcomeBMint2: PublicKey;
    let user2: Keypair;

    it("Initialize new market for Outcome B test", async () => {
      user2 = Keypair.generate();
      await provider.connection.requestAirdrop(user2.publicKey, 10 * LAMPORTS_PER_SOL);
      while (true) {
        const balance = await provider.connection.getBalance(user2.publicKey);
        if (balance > 0) break;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }

      const marketId2 = 2;
      const marketIdLe2 = Buffer.from([2, 0, 0, 0]);
      vaultPda2 = PublicKey.findProgramAddressSync([Buffer.from("vault"), marketIdLe2], program.programId)[0];
      outcomeAMint2 = PublicKey.findProgramAddressSync([Buffer.from("outcome_a"), marketIdLe2], program.programId)[0];
      outcomeBMint2 = PublicKey.findProgramAddressSync([Buffer.from("outcome_b"), marketIdLe2], program.programId)[0];
      marketPda2 = PublicKey.findProgramAddressSync([Buffer.from("market"), marketIdLe2], program.programId)[0];

      await new Promise((resolve) => setTimeout(resolve, 20000));

      await program.methods.initializeMarket(2, new anchor.BN(new Date().getTime() + 1000 * 60 * 60 * 24 * 30))
        .accounts({
          authority: provider.wallet.publicKey,
          collateralMint: collateralMint,
        })
        .rpc();

      await new Promise((resolve) => setTimeout(resolve, 5000));
    });

    it("Split tokens for Outcome B test", async () => {
      const userCollateralAccount2 = await getOrCreateAssociatedTokenAccount(provider.connection, user2, collateralMint, user2.publicKey);
      const userOutcomeAAccount2 = await getOrCreateAssociatedTokenAccount(provider.connection, user2, outcomeAMint2, user2.publicKey);
      const userOutcomeBAccount2 = await getOrCreateAssociatedTokenAccount(provider.connection, user2, outcomeBMint2, user2.publicKey);

      await mintTo(
        provider.connection,
        authority,
        collateralMint,
        userCollateralAccount2.address,
        authority,
        3000000
      );

      await new Promise((resolve) => setTimeout(resolve, 20000));

      await program.methods.splitTokens(new anchor.BN(2000000))
        .accountsPartial({
          user: user2.publicKey,
          userCollateral: userCollateralAccount2.address,
          collateralVault: vaultPda2,
          outcomeAMint: outcomeAMint2,
          outcomeBMint: outcomeBMint2,
          userOutcomeA: userOutcomeAAccount2.address,
          userOutcomeB: userOutcomeBAccount2.address,
          market: marketPda2,
        })
        .signers([user2])
        .rpc();

      await new Promise((resolve) => setTimeout(resolve, 5000));
    });

    it("Set winning side - Outcome B", async () => {
      await program.methods.setWinningSide({ outcomeB: {} })
        .accountsPartial({
          authority: provider.wallet.publicKey,
          market: marketPda2,
        })
        .rpc();

      await new Promise((resolve) => setTimeout(resolve, 5000));

      const market = await program.account.market.fetch(marketPda2);
      expect(market.isSettled).to.be.true;
      expect(market.winningOutcome).to.deep.equal({ outcomeB: {} });
    });

    it("Claim rewards - Outcome B winner", async () => {
      const userCollateralAccount2 = await getOrCreateAssociatedTokenAccount(provider.connection, user2, collateralMint, user2.publicKey);
      const userOutcomeAAccount2 = await getOrCreateAssociatedTokenAccount(provider.connection, user2, outcomeAMint2, user2.publicKey);
      const userOutcomeBAccount2 = await getOrCreateAssociatedTokenAccount(provider.connection, user2, outcomeBMint2, user2.publicKey);

      const outcomeBBalanceBefore = await provider.connection.getTokenAccountBalance(userOutcomeBAccount2.address);
      const collateralBalanceBefore = await provider.connection.getTokenAccountBalance(userCollateralAccount2.address);

      await program.methods.claimRewards(
        new anchor.BN(0), // amount_a
        new anchor.BN(outcomeBBalanceBefore.value.amount) // amount_b - should receive payout
      )
        .accountsPartial({
          user: user2.publicKey,
          userCollateral: userCollateralAccount2.address,
          collateralVault: vaultPda2,
          collateralMint: collateralMint,
          outcomeAMint: outcomeAMint2,
          outcomeBMint: outcomeBMint2,
          userOutcomeA: userOutcomeAAccount2.address,
          userOutcomeB: userOutcomeBAccount2.address,
          market: marketPda2,
        })
        .signers([user2])
        .rpc();

      await new Promise((resolve) => setTimeout(resolve, 5000));

      const outcomeBBalanceAfter = await provider.connection.getTokenAccountBalance(userOutcomeBAccount2.address);
      expect(outcomeBBalanceAfter.value.amount).to.equal("0");

      const collateralBalanceAfter = await provider.connection.getTokenAccountBalance(userCollateralAccount2.address);
      const expectedCollateral = parseInt(collateralBalanceBefore.value.amount) + parseInt(outcomeBBalanceBefore.value.amount);
      expect(collateralBalanceAfter.value.amount).to.equal(expectedCollateral.toString());
    });
  });

  describe("Set winning side and claim rewards - Neither outcome", () => {
    let marketPda3: PublicKey;
    let vaultPda3: PublicKey;
    let outcomeAMint3: PublicKey;
    let outcomeBMint3: PublicKey;
    let user3: Keypair;

    it("Initialize new market for Neither test", async () => {
      user3 = Keypair.generate();
      await provider.connection.requestAirdrop(user3.publicKey, 10 * LAMPORTS_PER_SOL);
      while (true) {
        const balance = await provider.connection.getBalance(user3.publicKey);
        if (balance > 0) break;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }

      const marketId3 = 3;
      const marketIdLe3 = Buffer.from([3, 0, 0, 0]);
      vaultPda3 = PublicKey.findProgramAddressSync([Buffer.from("vault"), marketIdLe3], program.programId)[0];
      outcomeAMint3 = PublicKey.findProgramAddressSync([Buffer.from("outcome_a"), marketIdLe3], program.programId)[0];
      outcomeBMint3 = PublicKey.findProgramAddressSync([Buffer.from("outcome_b"), marketIdLe3], program.programId)[0];
      marketPda3 = PublicKey.findProgramAddressSync([Buffer.from("market"), marketIdLe3], program.programId)[0];

      await new Promise((resolve) => setTimeout(resolve, 20000));

      await program.methods.initializeMarket(3, new anchor.BN(new Date().getTime() + 1000 * 60 * 60 * 24 * 30))
        .accounts({
          authority: provider.wallet.publicKey,
          collateralMint: collateralMint,
        })
        .rpc();

      await new Promise((resolve) => setTimeout(resolve, 5000));
    });

    it("Split tokens for Neither test", async () => {
      const userCollateralAccount3 = await getOrCreateAssociatedTokenAccount(provider.connection, user3, collateralMint, user3.publicKey);
      const userOutcomeAAccount3 = await getOrCreateAssociatedTokenAccount(provider.connection, user3, outcomeAMint3, user3.publicKey);
      const userOutcomeBAccount3 = await getOrCreateAssociatedTokenAccount(provider.connection, user3, outcomeBMint3, user3.publicKey);

      await mintTo(
        provider.connection,
        authority,
        collateralMint,
        userCollateralAccount3.address,
        authority,
        3000000
      );

      await new Promise((resolve) => setTimeout(resolve, 20000));

      await program.methods.splitTokens(new anchor.BN(2000000))
        .accountsPartial({
          user: user3.publicKey,
          userCollateral: userCollateralAccount3.address,
          collateralVault: vaultPda3,
          outcomeAMint: outcomeAMint3,
          outcomeBMint: outcomeBMint3,
          userOutcomeA: userOutcomeAAccount3.address,
          userOutcomeB: userOutcomeBAccount3.address,
          market: marketPda3,
        })
        .signers([user3])
        .rpc();

      await new Promise((resolve) => setTimeout(resolve, 5000));
    });

    it("Set winning side - Neither", async () => {
      await program.methods.setWinningSide({ neither: {} })
        .accountsPartial({
          authority: provider.wallet.publicKey,
          market: marketPda3,
        })
        .rpc();

      await new Promise((resolve) => setTimeout(resolve, 5000));

      const market = await program.account.market.fetch(marketPda3);
      expect(market.isSettled).to.be.true;
      expect(market.winningOutcome).to.deep.equal({ neither: {} });
    });

    it("Claim rewards - Neither outcome (both tokens required)", async () => {
      const userCollateralAccount3 = await getOrCreateAssociatedTokenAccount(provider.connection, user3, collateralMint, user3.publicKey);
      const userOutcomeAAccount3 = await getOrCreateAssociatedTokenAccount(provider.connection, user3, outcomeAMint3, user3.publicKey);
      const userOutcomeBAccount3 = await getOrCreateAssociatedTokenAccount(provider.connection, user3, outcomeBMint3, user3.publicKey);

      const outcomeABalanceBefore = await provider.connection.getTokenAccountBalance(userOutcomeAAccount3.address);
      const outcomeBBalanceBefore = await provider.connection.getTokenAccountBalance(userOutcomeBAccount3.address);
      const collateralBalanceBefore = await provider.connection.getTokenAccountBalance(userCollateralAccount3.address);

      // When neither wins, you need both tokens to redeem
      const redeemAmount = Math.min(
        parseInt(outcomeABalanceBefore.value.amount),
        parseInt(outcomeBBalanceBefore.value.amount)
      );

      await program.methods.claimRewards(
        new anchor.BN(outcomeABalanceBefore.value.amount),
        new anchor.BN(outcomeBBalanceBefore.value.amount)
      )
        .accountsPartial({
          user: user3.publicKey,
          userCollateral: userCollateralAccount3.address,
          collateralVault: vaultPda3,
          collateralMint: collateralMint,
          outcomeAMint: outcomeAMint3,
          outcomeBMint: outcomeBMint3,
          userOutcomeA: userOutcomeAAccount3.address,
          userOutcomeB: userOutcomeBAccount3.address,
          market: marketPda3,
        })
        .signers([user3])
        .rpc();

      await new Promise((resolve) => setTimeout(resolve, 5000));

      // Both outcome tokens should be burned (the redeemable pair amount)
      const outcomeABalanceAfter = await provider.connection.getTokenAccountBalance(userOutcomeAAccount3.address);
      const outcomeBBalanceAfter = await provider.connection.getTokenAccountBalance(userOutcomeBAccount3.address);
      expect(outcomeABalanceAfter.value.amount).to.equal("0");
      expect(outcomeBBalanceAfter.value.amount).to.equal("0");

      // Should receive collateral equal to the redeemable pairs
      const collateralBalanceAfter = await provider.connection.getTokenAccountBalance(userCollateralAccount3.address);
      const expectedCollateral = parseInt(collateralBalanceBefore.value.amount) + redeemAmount;
      expect(collateralBalanceAfter.value.amount).to.equal(expectedCollateral.toString());
    });
  });
});
