const hre = require("hardhat");

/**
 * @notice Script to register an identity on the local Hardhat network.
 *         Demonstrates the full flow:
 *           1. Generate identity hash off-chain
 *           2. Issuer signs the hash
 *           3. User calls registerIdentity()
 */
async function main() {
  const [deployer, user] = await hre.ethers.getSigners();
  const fs = require("fs");
  const path = require("path");

  // Load deployed addresses
  const addressesPath = path.join(__dirname, "..", "deployed-addresses.json");
  if (!fs.existsSync(addressesPath)) {
    console.error("Run deploy.js first!");
    process.exit(1);
  }
  const addresses = JSON.parse(fs.readFileSync(addressesPath, "utf-8"));

  console.log("╔══════════════════════════════════════════════╗");
  console.log("║   zkKYC — Register Identity Script           ║");
  console.log("╚══════════════════════════════════════════════╝\n");

  // Connect to contracts
  const identityRegistry = await hre.ethers.getContractAt(
    "IdentityRegistry",
    addresses.contracts.IdentityRegistry
  );

  // ── Simulate user identity data (NEVER goes on-chain) ──
  const name = "Alice Johnson";
  const dob = "1995-06-15";
  const nationalId = "IN-XXXX-YYYY-1234";
  const salt = hre.ethers.hexlify(hre.ethers.randomBytes(32));

  console.log("  User PII (LOCAL ONLY — never sent to chain):");
  console.log(`    Name:       ${name}`);
  console.log(`    DOB:        ${dob}`);
  console.log(`    NationalId: ${nationalId}`);
  console.log(`    Salt:       ${salt}\n`);

  // ── Compute identity hash ──
  const identityHash = hre.ethers.keccak256(
    hre.ethers.AbiCoder.defaultAbiCoder().encode(
      ["string", "string", "string", "bytes32"],
      [name, dob, nationalId, salt]
    )
  );
  console.log(`  Identity Hash: ${identityHash}`);

  // ── Issuer signs the hash ──
  const messageHash = hre.ethers.keccak256(
    hre.ethers.solidityPacked(
      ["bytes32", "address"],
      [identityHash, user.address]
    )
  );
  const issuerSignature = await deployer.signMessage(
    hre.ethers.getBytes(messageHash)
  );
  console.log(`  Issuer Signature: ${issuerSignature.slice(0, 42)}...`);

  // ── Register identity (as user) ──
  console.log("\n  Registering identity on-chain...");
  const tx = await identityRegistry
    .connect(user)
    .registerIdentity(identityHash, issuerSignature);
  await tx.wait();

  // ── Verify ──
  const isVerified = await identityRegistry.isVerified(user.address);
  const record = await identityRegistry.getIdentityRecord(user.address);
  const sbtId = await identityRegistry.getSbtTokenId(user.address);

  console.log(`\n  ✓ Identity registered!`);
  console.log(`    Is Verified: ${isVerified}`);
  console.log(`    SBT Token ID: ${sbtId}`);
  console.log(`    Issued By: ${record.issuedBy}`);
  console.log(`    Registered At: ${new Date(Number(record.registeredAt) * 1000).toISOString()}`);

  console.log("\n╔══════════════════════════════════════════════╗");
  console.log("║       Registration Complete!                  ║");
  console.log("╚══════════════════════════════════════════════╝\n");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Registration failed:", error);
    process.exit(1);
  });
