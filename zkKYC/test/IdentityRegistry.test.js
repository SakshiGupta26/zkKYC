const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("IdentityRegistry", function () {
  let trustedIssuer;
  let identityRegistry;
  let owner, issuer, user, user2, guardian1, guardian2, guardian3, guardian4, guardian5, outsider;

  // Helper: generate identity hash
  function generateIdentityHash(name, dob, nationalId, salt) {
    return ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ["string", "string", "string", "bytes32"],
        [name, dob, nationalId, salt]
      )
    );
  }

  // Helper: issuer signs identityHash + userAddress
  async function signIdentity(signer, identityHash, userAddress) {
    const messageHash = ethers.keccak256(
      ethers.solidityPacked(
        ["bytes32", "address"],
        [identityHash, userAddress]
      )
    );
    return signer.signMessage(ethers.getBytes(messageHash));
  }

  beforeEach(async function () {
    [owner, issuer, user, user2, guardian1, guardian2, guardian3, guardian4, guardian5, outsider] =
      await ethers.getSigners();

    // Deploy TrustedIssuer
    const TrustedIssuer = await ethers.getContractFactory("TrustedIssuer");
    trustedIssuer = await TrustedIssuer.deploy();
    await trustedIssuer.waitForDeployment();

    // Add issuer to whitelist
    await trustedIssuer.addIssuer(issuer.address, "Test KYC Provider");

    // Deploy IdentityRegistry
    const IdentityRegistry = await ethers.getContractFactory("IdentityRegistry");
    identityRegistry = await IdentityRegistry.deploy(
      await trustedIssuer.getAddress()
    );
    await identityRegistry.waitForDeployment();
  });

  // ──────────────────────────────────────────────────────
  //  Registration Tests
  // ──────────────────────────────────────────────────────

  describe("registerIdentity", function () {
    it("should register identity with a valid issuer signature", async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const identityHash = generateIdentityHash("Alice", "1995-06-15", "IN-1234", salt);
      const signature = await signIdentity(issuer, identityHash, user.address);

      await expect(
        identityRegistry.connect(user).registerIdentity(identityHash, signature)
      )
        .to.emit(identityRegistry, "IdentityRegistered")
        .withArgs(user.address, identityHash, issuer.address, 1, (val) => val > 0);

      // Verify state
      expect(await identityRegistry.isVerified(user.address)).to.be.true;
      const record = await identityRegistry.getIdentityRecord(user.address);
      expect(record.identityHash).to.equal(identityHash);
      expect(record.owner).to.equal(user.address);
      expect(record.isVerified).to.be.true;
      expect(record.issuedBy).to.equal(issuer.address);
    });

    it("should mint a Soulbound Token on registration", async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const identityHash = generateIdentityHash("Alice", "1995-06-15", "IN-1234", salt);
      const signature = await signIdentity(issuer, identityHash, user.address);

      await identityRegistry.connect(user).registerIdentity(identityHash, signature);

      expect(await identityRegistry.balanceOf(user.address)).to.equal(1);
      expect(await identityRegistry.getSbtTokenId(user.address)).to.equal(1);
    });

    it("should reject registration with invalid issuer signature", async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const identityHash = generateIdentityHash("Alice", "1995-06-15", "IN-1234", salt);

      // Sign with non-trusted signer
      const badSignature = await signIdentity(outsider, identityHash, user.address);

      await expect(
        identityRegistry.connect(user).registerIdentity(identityHash, badSignature)
      ).to.be.revertedWithCustomError(identityRegistry, "IssuerNotTrusted");
    });

    it("should reject duplicate registration", async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const identityHash = generateIdentityHash("Alice", "1995-06-15", "IN-1234", salt);
      const signature = await signIdentity(issuer, identityHash, user.address);

      await identityRegistry.connect(user).registerIdentity(identityHash, signature);

      // Try to register again
      const salt2 = ethers.hexlify(ethers.randomBytes(32));
      const hash2 = generateIdentityHash("Alice", "1995-06-15", "IN-1234", salt2);
      const sig2 = await signIdentity(issuer, hash2, user.address);

      await expect(
        identityRegistry.connect(user).registerIdentity(hash2, sig2)
      ).to.be.revertedWithCustomError(identityRegistry, "IdentityAlreadyRegistered");
    });

    it("should reject duplicate identity hash", async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const identityHash = generateIdentityHash("Alice", "1995-06-15", "IN-1234", salt);
      const signature = await signIdentity(issuer, identityHash, user.address);

      await identityRegistry.connect(user).registerIdentity(identityHash, signature);

      // User2 tries to register with the same hash
      const sig2 = await signIdentity(issuer, identityHash, user2.address);
      await expect(
        identityRegistry.connect(user2).registerIdentity(identityHash, sig2)
      ).to.be.revertedWithCustomError(identityRegistry, "HashAlreadyUsed");
    });

    it("should reject zero hash", async function () {
      const signature = await signIdentity(issuer, ethers.ZeroHash, user.address);
      await expect(
        identityRegistry.connect(user).registerIdentity(ethers.ZeroHash, signature)
      ).to.be.revertedWithCustomError(identityRegistry, "InvalidHash");
    });
  });

  // ──────────────────────────────────────────────────────
  //  Revocation Tests
  // ──────────────────────────────────────────────────────

  describe("revokeIdentity", function () {
    let identityHash;

    beforeEach(async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      identityHash = generateIdentityHash("Alice", "1995-06-15", "IN-1234", salt);
      const signature = await signIdentity(issuer, identityHash, user.address);
      await identityRegistry.connect(user).registerIdentity(identityHash, signature);
    });

    it("should revoke identity and burn SBT", async function () {
      await expect(identityRegistry.connect(user).revokeIdentity())
        .to.emit(identityRegistry, "IdentityRevoked")
        .withArgs(user.address, (val) => val > 0);

      expect(await identityRegistry.isVerified(user.address)).to.be.false;
      expect(await identityRegistry.balanceOf(user.address)).to.equal(0);
    });

    it("should fail if identity not registered", async function () {
      await expect(
        identityRegistry.connect(outsider).revokeIdentity()
      ).to.be.revertedWithCustomError(identityRegistry, "IdentityNotRegistered");
    });
  });

  // ──────────────────────────────────────────────────────
  //  SBT Non-Transferability
  // ──────────────────────────────────────────────────────

  describe("Soulbound Token (SBT)", function () {
    beforeEach(async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      const identityHash = generateIdentityHash("Alice", "1995-06-15", "IN-1234", salt);
      const signature = await signIdentity(issuer, identityHash, user.address);
      await identityRegistry.connect(user).registerIdentity(identityHash, signature);
    });

    it("should not allow transferring SBT", async function () {
      const tokenId = await identityRegistry.getSbtTokenId(user.address);
      await expect(
        identityRegistry.connect(user).transferFrom(user.address, outsider.address, tokenId)
      ).to.be.revertedWithCustomError(identityRegistry, "SoulboundTokenNonTransferable");
    });

    it("should have correct token name and symbol", async function () {
      expect(await identityRegistry.name()).to.equal("zkKYC Soulbound Identity");
      expect(await identityRegistry.symbol()).to.equal("ZKID");
    });
  });

  // ──────────────────────────────────────────────────────
  //  Social Recovery Tests
  // ──────────────────────────────────────────────────────

  describe("Social Recovery", function () {
    let identityHash;

    beforeEach(async function () {
      const salt = ethers.hexlify(ethers.randomBytes(32));
      identityHash = generateIdentityHash("Alice", "1995-06-15", "IN-1234", salt);
      const signature = await signIdentity(issuer, identityHash, user.address);
      await identityRegistry.connect(user).registerIdentity(identityHash, signature);

      // Set guardians
      await identityRegistry.connect(user).setGuardians([
        guardian1.address,
        guardian2.address,
        guardian3.address,
        guardian4.address,
        guardian5.address,
      ]);
    });

    it("should set guardians successfully", async function () {
      const guardians = await identityRegistry.getGuardians(user.address);
      expect(guardians.length).to.equal(5);
      expect(guardians[0]).to.equal(guardian1.address);
    });

    it("should reject fewer than 3 guardians", async function () {
      const salt2 = ethers.hexlify(ethers.randomBytes(32));
      const hash2 = generateIdentityHash("Bob", "1990-01-01", "US-5678", salt2);
      const sig2 = await signIdentity(issuer, hash2, user2.address);
      await identityRegistry.connect(user2).registerIdentity(hash2, sig2);

      await expect(
        identityRegistry.connect(user2).setGuardians([guardian1.address, guardian2.address])
      ).to.be.revertedWithCustomError(identityRegistry, "GuardianCountBelowThreshold");
    });

    it("should complete recovery with 3-of-5 guardian approvals", async function () {
      const newOwner = user2;

      // Guardian 1 initiates recovery
      await identityRegistry
        .connect(guardian1)
        .initiateRecovery(user.address, newOwner.address);

      // Guardian 2 approves
      await identityRegistry.connect(guardian2).approveRecovery(user.address);

      // Guardian 3 approves → threshold met → auto-execute
      await expect(
        identityRegistry.connect(guardian3).approveRecovery(user.address)
      )
        .to.emit(identityRegistry, "RecoveryExecuted")
        .withArgs(user.address, newOwner.address, (val) => val > 0);

      // Verify: old owner → not verified, new owner → verified
      expect(await identityRegistry.isVerified(user.address)).to.be.false;
      expect(await identityRegistry.isVerified(newOwner.address)).to.be.true;

      // New owner has SBT
      expect(await identityRegistry.balanceOf(newOwner.address)).to.equal(1);
    });

    it("should reject recovery from non-guardian", async function () {
      await expect(
        identityRegistry.connect(outsider).initiateRecovery(user.address, user2.address)
      ).to.be.revertedWithCustomError(identityRegistry, "NotAGuardian");
    });

    it("should reject double voting", async function () {
      await identityRegistry
        .connect(guardian1)
        .initiateRecovery(user.address, user2.address);

      await expect(
        identityRegistry.connect(guardian1).approveRecovery(user.address)
      ).to.be.revertedWithCustomError(identityRegistry, "AlreadyVoted");
    });
  });
});
