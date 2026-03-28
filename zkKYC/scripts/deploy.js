const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

/**
 * @notice Deploys all zkKYC contracts in dependency order:
 *         1. TrustedIssuer
 *         2. AccessController
 *         3. IdentityRegistry (depends on TrustedIssuer)
 *         4. ClaimVerifier (depends on IdentityRegistry + AccessController)
 *
 *         Saves deployed addresses to deployed-addresses.json
 */
async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("╔══════════════════════════════════════════════╗");
  console.log("║       zkKYC — Deployment Script              ║");
  console.log("╚══════════════════════════════════════════════╝");
  console.log(`\n  Deployer: ${deployer.address}`);
  console.log(
    `  Balance:  ${hre.ethers.formatEther(
      await hre.ethers.provider.getBalance(deployer.address)
    )} ETH\n`
  );

  // ── 1. Deploy TrustedIssuer ──
  console.log("1/4  Deploying TrustedIssuer...");
  const TrustedIssuer = await hre.ethers.getContractFactory("TrustedIssuer");
  const trustedIssuer = await TrustedIssuer.deploy();
  await trustedIssuer.waitForDeployment();
  const trustedIssuerAddress = await trustedIssuer.getAddress();
  console.log(`     ✓ TrustedIssuer deployed at: ${trustedIssuerAddress}`);

  // ── 2. Deploy AccessController ──
  console.log("2/4  Deploying AccessController...");
  const AccessController = await hre.ethers.getContractFactory(
    "AccessController"
  );
  const accessController = await AccessController.deploy();
  await accessController.waitForDeployment();
  const accessControllerAddress = await accessController.getAddress();
  console.log(
    `     ✓ AccessController deployed at: ${accessControllerAddress}`
  );

  // ── 3. Deploy IdentityRegistry ──
  console.log("3/4  Deploying IdentityRegistry...");
  const IdentityRegistry = await hre.ethers.getContractFactory(
    "IdentityRegistry"
  );
  const identityRegistry = await IdentityRegistry.deploy(
    trustedIssuerAddress
  );
  await identityRegistry.waitForDeployment();
  const identityRegistryAddress = await identityRegistry.getAddress();
  console.log(
    `     ✓ IdentityRegistry deployed at: ${identityRegistryAddress}`
  );

  // ── 4. Deploy ClaimVerifier ──
  console.log("4/4  Deploying ClaimVerifier...");
  const ClaimVerifier = await hre.ethers.getContractFactory("ClaimVerifier");
  const claimVerifier = await ClaimVerifier.deploy(
    identityRegistryAddress,
    accessControllerAddress
  );
  await claimVerifier.waitForDeployment();
  const claimVerifierAddress = await claimVerifier.getAddress();
  console.log(`     ✓ ClaimVerifier deployed at: ${claimVerifierAddress}`);

  // ── Add the deployer as a trusted issuer (for local testing) ──
  console.log("\n  Adding deployer as trusted issuer (testing only)...");
  await trustedIssuer.addIssuer(deployer.address, "Local Test Issuer");
  console.log("     ✓ Deployer added as trusted issuer");

  // ── Save addresses ──
  const addresses = {
    network: hre.network.name,
    deployer: deployer.address,
    contracts: {
      TrustedIssuer: trustedIssuerAddress,
      AccessController: accessControllerAddress,
      IdentityRegistry: identityRegistryAddress,
      ClaimVerifier: claimVerifierAddress,
    },
    deployedAt: new Date().toISOString(),
  };

  const outputPath = path.join(__dirname, "..", "deployed-addresses.json");
  fs.writeFileSync(outputPath, JSON.stringify(addresses, null, 2));
  console.log(`\n  ✓ Addresses saved to deployed-addresses.json`);

  console.log("\n╔══════════════════════════════════════════════╗");
  console.log("║       Deployment Complete!                    ║");
  console.log("╚══════════════════════════════════════════════╝\n");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Deployment failed:", error);
    process.exit(1);
  });
