const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("ClaimVerifier", function () {
  let trustedIssuer, identityRegistry, accessController, claimVerifier;
  let owner, issuer, user, dApp, dApp2, delegate, outsider;

  // Claim type enum values
  const ClaimType = {
    AGE_ABOVE_18: 0,
    AGE_ABOVE_21: 1,
    IS_CITIZEN: 2,
    IS_ACCREDITED_INVESTOR: 3,
    NOT_SANCTIONED: 4,
    UNIQUE_HUMAN: 5,
  };

  // Helper: generate identity hash
  function generateIdentityHash(name, dob, nationalId, salt) {
    return ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["string", "string", "string", "bytes32"],
        [name, dob, nationalId, salt]
      )
    );
  }

  // Helper: sign identity hash
  async function signIdentity(signer, identityHash, userAddress) {
    const messageHash = ethers.keccak256(
      ethers.solidityPacked(
        ["bytes32", "address"],
        [identityHash, userAddress]
      )
    );
    return signer.signMessage(ethers.getBytes(messageHash));
  }

  // Helper: generate a claim proof hash (simulates off-chain ZK proof)
  function generateProofHash(data, claimType, salt) {
    return ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["string", "uint8", "bytes32"],
        [data, claimType, salt]
      )
    );
  }

  // Helper: issuer signs a claim proof
  async function signClaim(signer, proofHash, userAddress, claimType) {
    const messageHash = ethers.keccak256(
      ethers.solidityPacked(
        ["bytes32", "address", "uint8"],
        [proofHash, userAddress, claimType]
      )
    );
    return signer.signMessage(ethers.getBytes(messageHash));
  }

  beforeEach(async function () {
    [owner, issuer, user, dApp, dApp2, delegate, outsider] =
      await ethers.getSigners();

    // Deploy TrustedIssuer
    const TrustedIssuer = await ethers.getContractFactory("TrustedIssuer");
    trustedIssuer = await TrustedIssuer.deploy();
    await trustedIssuer.waitForDeployment();
    await trustedIssuer.addIssuer(issuer.address, "Test KYC Provider");

    // Deploy AccessController
    const AccessController = await ethers.getContractFactory("AccessController");
    accessController = await AccessController.deploy();
    await accessController.waitForDeployment();

    // Deploy IdentityRegistry
    const IdentityRegistry = await ethers.getContractFactory("IdentityRegistry");
    identityRegistry = await IdentityRegistry.deploy(
      await trustedIssuer.getAddress()
    );
    await identityRegistry.waitForDeployment();

    // Deploy ClaimVerifier
    const ClaimVerifierFactory = await ethers.getContractFactory("ClaimVerifier");
    claimVerifier = await ClaimVerifierFactory.deploy(
      await identityRegistry.getAddress(),
      await accessController.getAddress()
    );
    await claimVerifier.waitForDeployment();

    // Register user identity
    const salt = ethers.hexlify(ethers.randomBytes(32));
    const identityHash = generateIdentityHash("Alice", "1995-06-15", "IN-1234", salt);
    const identitySig = await signIdentity(issuer, identityHash, user.address);
    await identityRegistry.connect(user).registerIdentity(identityHash, identitySig);

    // Grant dApp access to AGE_ABOVE_18 claim for this user
    await accessController.connect(user).grantAccess(dApp.address, [
      ClaimType.AGE_ABOVE_18,
      ClaimType.AGE_ABOVE_21,
      ClaimType.IS_CITIZEN,
    ]);
  });

  // ──────────────────────────────────────────────────────
  //  Submit Claim Tests
  // ──────────────────────────────────────────────────────

  describe("submitClaim", function () {
    it("should submit a valid AGE_ABOVE_18 claim", async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const proofHash = generateProofHash("1995-06-15", ClaimType.AGE_ABOVE_18, salt);
      const expiry = (await time.latest()) + 365 * 24 * 3600; // 1 year

      const claimSig = await signClaim(
        issuer,
        proofHash,
        user.address,
        ClaimType.AGE_ABOVE_18
      );

      await expect(
        claimVerifier
          .connect(user)
          .submitClaim(ClaimType.AGE_ABOVE_18, proofHash, expiry, claimSig)
      )
        .to.emit(claimVerifier, "ClaimSubmitted")
        .withArgs(user.address, ClaimType.AGE_ABOVE_18, proofHash, expiry, (v) => v > 0);

      // Check claim is stored
      const claim = await claimVerifier.getClaim(user.address, ClaimType.AGE_ABOVE_18);
      expect(claim.proofHash).to.equal(proofHash);
      expect(claim.isActive).to.be.true;
      expect(claim.verifiedBy).to.equal(issuer.address);
    });

    it("should reject claim from unverified user", async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const proofHash = generateProofHash("data", ClaimType.AGE_ABOVE_18, salt);
      const expiry = (await time.latest()) + 365 * 24 * 3600;
      const claimSig = await signClaim(
        issuer,
        proofHash,
        outsider.address,
        ClaimType.AGE_ABOVE_18
      );

      await expect(
        claimVerifier
          .connect(outsider)
          .submitClaim(ClaimType.AGE_ABOVE_18, proofHash, expiry, claimSig)
      ).to.be.revertedWithCustomError(claimVerifier, "IdentityNotVerified");
    });

    it("should reject claim with untrusted issuer signature", async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const proofHash = generateProofHash("data", ClaimType.AGE_ABOVE_18, salt);
      const expiry = (await time.latest()) + 365 * 24 * 3600;
      const badSig = await signClaim(
        outsider,
        proofHash,
        user.address,
        ClaimType.AGE_ABOVE_18
      );

      await expect(
        claimVerifier
          .connect(user)
          .submitClaim(ClaimType.AGE_ABOVE_18, proofHash, expiry, badSig)
      ).to.be.revertedWithCustomError(claimVerifier, "IssuerNotTrusted");
    });

    it("should reject expired expiry timestamp", async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const proofHash = generateProofHash("data", ClaimType.AGE_ABOVE_18, salt);
      const pastExpiry = (await time.latest()) - 1;
      const claimSig = await signClaim(
        issuer,
        proofHash,
        user.address,
        ClaimType.AGE_ABOVE_18
      );

      await expect(
        claimVerifier
          .connect(user)
          .submitClaim(ClaimType.AGE_ABOVE_18, proofHash, pastExpiry, claimSig)
      ).to.be.revertedWithCustomError(claimVerifier, "InvalidExpiry");
    });

    it("should update reputation score on claim submission", async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const proofHash = generateProofHash("data", ClaimType.AGE_ABOVE_18, salt);
      const expiry = (await time.latest()) + 365 * 24 * 3600;
      const claimSig = await signClaim(
        issuer,
        proofHash,
        user.address,
        ClaimType.AGE_ABOVE_18
      );

      await claimVerifier
        .connect(user)
        .submitClaim(ClaimType.AGE_ABOVE_18, proofHash, expiry, claimSig);

      const reputation = await claimVerifier.getReputationScore(user.address);
      expect(reputation).to.equal(10); // AGE_ABOVE_18 = 10 points
    });
  });

  // ──────────────────────────────────────────────────────
  //  Verify Claim Tests
  // ──────────────────────────────────────────────────────

  describe("verifyClaim", function () {
    let proofHash, expiry;

    beforeEach(async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      proofHash = generateProofHash("1995-06-15", ClaimType.AGE_ABOVE_18, salt);
      expiry = (await time.latest()) + 365 * 24 * 3600;

      const claimSig = await signClaim(
        issuer,
        proofHash,
        user.address,
        ClaimType.AGE_ABOVE_18
      );

      await claimVerifier
        .connect(user)
        .submitClaim(ClaimType.AGE_ABOVE_18, proofHash, expiry, claimSig);
    });

    it("should return true for valid, non-expired claim", async function () {
      const result = await claimVerifier
        .connect(dApp)
        .verifyClaim.staticCall(user.address, ClaimType.AGE_ABOVE_18);
      expect(result).to.be.true;
    });

    it("should return false for expired claim", async function () {
      // Advance time past expiry
      await time.increaseTo(expiry + 1);

      await expect(
        claimVerifier.connect(dApp).verifyClaim(user.address, ClaimType.AGE_ABOVE_18)
      ).to.emit(claimVerifier, "ClaimExpired");
    });

    it("should reject unauthorized dApp (no access granted)", async function () {
      // dApp2 has no access
      await expect(
        claimVerifier.connect(dApp2).verifyClaim(user.address, ClaimType.AGE_ABOVE_18)
      ).to.be.revertedWithCustomError(claimVerifier, "AccessDenied");
    });

    it("should return false for non-existent claim", async function () {
      const result = await claimVerifier
        .connect(dApp)
        .verifyClaim.staticCall(user.address, ClaimType.IS_CITIZEN);
      expect(result).to.be.false;
    });
  });

  // ──────────────────────────────────────────────────────
  //  Batch Verification Tests
  // ──────────────────────────────────────────────────────

  describe("batchVerifyClaims", function () {
    it("should verify multiple claims in one transaction", async function () {
      // Submit two claims
      const salt1 = ethers.hexlify(ethers.randomBytes(32));
      const salt2 = ethers.hexlify(ethers.randomBytes(32));
      const expiry = (await time.latest()) + 365 * 24 * 3600;

      const proof1 = generateProofHash("1995-06-15", ClaimType.AGE_ABOVE_18, salt1);
      const sig1 = await signClaim(issuer, proof1, user.address, ClaimType.AGE_ABOVE_18);
      await claimVerifier
        .connect(user)
        .submitClaim(ClaimType.AGE_ABOVE_18, proof1, expiry, sig1);

      const proof2 = generateProofHash("IN-CITIZEN", ClaimType.IS_CITIZEN, salt2);
      const sig2 = await signClaim(issuer, proof2, user.address, ClaimType.IS_CITIZEN);
      await claimVerifier
        .connect(user)
        .submitClaim(ClaimType.IS_CITIZEN, proof2, expiry, sig2);

      // Batch verify
      const results = await claimVerifier
        .connect(dApp)
        .batchVerifyClaims.staticCall(user.address, [
          ClaimType.AGE_ABOVE_18,
          ClaimType.IS_CITIZEN,
          ClaimType.AGE_ABOVE_21, // Not submitted
        ]);

      expect(results[0]).to.be.true;  // AGE_ABOVE_18
      expect(results[1]).to.be.true;  // IS_CITIZEN
      expect(results[2]).to.be.false; // AGE_ABOVE_21 (not submitted)
    });
  });

  // ──────────────────────────────────────────────────────
  //  Access Control Tests
  // ──────────────────────────────────────────────────────

  describe("Access Grant/Revoke Flow", function () {
    it("should allow verification after access grant", async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const proofHash = generateProofHash("data", ClaimType.AGE_ABOVE_18, salt);
      const expiry = (await time.latest()) + 365 * 24 * 3600;
      const claimSig = await signClaim(issuer, proofHash, user.address, ClaimType.AGE_ABOVE_18);

      await claimVerifier
        .connect(user)
        .submitClaim(ClaimType.AGE_ABOVE_18, proofHash, expiry, claimSig);

      // Grant access to dApp2
      await accessController
        .connect(user)
        .grantAccess(dApp2.address, [ClaimType.AGE_ABOVE_18]);

      // dApp2 can now verify
      const result = await claimVerifier
        .connect(dApp2)
        .verifyClaim.staticCall(user.address, ClaimType.AGE_ABOVE_18);
      expect(result).to.be.true;
    });

    it("should deny verification after access revoke", async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const proofHash = generateProofHash("data", ClaimType.AGE_ABOVE_18, salt);
      const expiry = (await time.latest()) + 365 * 24 * 3600;
      const claimSig = await signClaim(issuer, proofHash, user.address, ClaimType.AGE_ABOVE_18);

      await claimVerifier
        .connect(user)
        .submitClaim(ClaimType.AGE_ABOVE_18, proofHash, expiry, claimSig);

      // Revoke dApp's access
      await accessController.connect(user).revokeAccess(dApp.address);

      // dApp can no longer verify
      await expect(
        claimVerifier.connect(dApp).verifyClaim(user.address, ClaimType.AGE_ABOVE_18)
      ).to.be.revertedWithCustomError(claimVerifier, "AccessDenied");
    });
  });

  // ──────────────────────────────────────────────────────
  //  Revoked Identity Tests
  // ──────────────────────────────────────────────────────

  describe("Revoked Identity", function () {
    it("should not allow claim submission after identity revocation", async function () {
      // Revoke identity
      await identityRegistry.connect(user).revokeIdentity();

      const salt = ethers.hexlify(ethers.randomBytes(32));
      const proofHash = generateProofHash("data", ClaimType.AGE_ABOVE_18, salt);
      const expiry = (await time.latest()) + 365 * 24 * 3600;
      const claimSig = await signClaim(issuer, proofHash, user.address, ClaimType.AGE_ABOVE_18);

      await expect(
        claimVerifier
          .connect(user)
          .submitClaim(ClaimType.AGE_ABOVE_18, proofHash, expiry, claimSig)
      ).to.be.revertedWithCustomError(claimVerifier, "IdentityNotVerified");
    });
  });

  // ──────────────────────────────────────────────────────
  //  Claim Delegation Tests
  // ──────────────────────────────────────────────────────

  describe("Claim Delegation", function () {
    it("should allow delegate to renew claim", async function () {
      // Submit initial claim
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const proofHash = generateProofHash("data", ClaimType.AGE_ABOVE_18, salt);
      const expiry = (await time.latest()) + 30 * 24 * 3600; // 30 days
      const claimSig = await signClaim(issuer, proofHash, user.address, ClaimType.AGE_ABOVE_18);

      await claimVerifier
        .connect(user)
        .submitClaim(ClaimType.AGE_ABOVE_18, proofHash, expiry, claimSig);

      // Delegate to an app
      await claimVerifier
        .connect(user)
        .delegateClaim(delegate.address, ClaimType.AGE_ABOVE_18);

      expect(
        await claimVerifier.isDelegationActive(
          user.address,
          delegate.address,
          ClaimType.AGE_ABOVE_18
        )
      ).to.be.true;

      // Delegate renews with new proof
      const newSalt = ethers.hexlify(ethers.randomBytes(32));
      const newProof = generateProofHash("data-renewed", ClaimType.AGE_ABOVE_18, newSalt);
      const newExpiry = (await time.latest()) + 365 * 24 * 3600;
      const newSig = await signClaim(issuer, newProof, user.address, ClaimType.AGE_ABOVE_18);

      await claimVerifier
        .connect(delegate)
        .renewClaimAsDelegate(
          user.address,
          ClaimType.AGE_ABOVE_18,
          newProof,
          newExpiry,
          newSig
        );

      const claim = await claimVerifier.getClaim(user.address, ClaimType.AGE_ABOVE_18);
      expect(claim.proofHash).to.equal(newProof);
      expect(claim.expiresAt).to.equal(newExpiry);
    });

    it("should reject renewal from non-delegate", async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const proofHash = generateProofHash("data", ClaimType.AGE_ABOVE_18, salt);
      const expiry = (await time.latest()) + 365 * 24 * 3600;
      const claimSig = await signClaim(issuer, proofHash, user.address, ClaimType.AGE_ABOVE_18);

      await expect(
        claimVerifier
          .connect(outsider)
          .renewClaimAsDelegate(
            user.address,
            ClaimType.AGE_ABOVE_18,
            proofHash,
            expiry,
            claimSig
          )
      ).to.be.revertedWithCustomError(claimVerifier, "NotDelegateForClaim");
    });

    it("should revoke delegation", async function () {
      await claimVerifier
        .connect(user)
        .delegateClaim(delegate.address, ClaimType.AGE_ABOVE_18);

      await claimVerifier
        .connect(user)
        .revokeDelegation(delegate.address, ClaimType.AGE_ABOVE_18);

      expect(
        await claimVerifier.isDelegationActive(
          user.address,
          delegate.address,
          ClaimType.AGE_ABOVE_18
        )
      ).to.be.false;
    });
  });

  // ──────────────────────────────────────────────────────
  //  Claim Revocation by User
  // ──────────────────────────────────────────────────────

  describe("revokeClaim", function () {
    it("should allow user to revoke their own claim", async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const proofHash = generateProofHash("data", ClaimType.AGE_ABOVE_18, salt);
      const expiry = (await time.latest()) + 365 * 24 * 3600;
      const claimSig = await signClaim(issuer, proofHash, user.address, ClaimType.AGE_ABOVE_18);

      await claimVerifier
        .connect(user)
        .submitClaim(ClaimType.AGE_ABOVE_18, proofHash, expiry, claimSig);

      await expect(
        claimVerifier.connect(user).revokeClaim(ClaimType.AGE_ABOVE_18)
      )
        .to.emit(claimVerifier, "ClaimRevoked")
        .withArgs(user.address, ClaimType.AGE_ABOVE_18, (v) => v > 0);

      const claim = await claimVerifier.getClaim(user.address, ClaimType.AGE_ABOVE_18);
      expect(claim.isActive).to.be.false;
    });
  });
});
