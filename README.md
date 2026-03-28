<div align="center">
  <img src="https://upload.wikimedia.org/wikipedia/commons/thumb/c/c5/Hexagon_blank.svg/120px-Hexagon_blank.svg.png" width="100" alt="zkKYC Logo">
  <h1>🛡️ zkKYC Protocol</h1>
  <p><strong>Decentralized & Privacy-Preserving Digital Identity built on Ethereum</strong></p>

  <p>
    <img src="https://img.shields.io/badge/Ethereum-3C3C3D?style=for-the-badge&logo=Ethereum&logoColor=white" alt="Ethereum" />
    <img src="https://img.shields.io/badge/Solidity-%23363636.svg?style=for-the-badge&logo=solidity&logoColor=white" alt="Solidity" />
    <img src="https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white" alt="Tailwind" />
  </p>
</div>

<hr />

## 📖 Overview

**zkKYC** is a production-quality Decentralized Identity system allowing users to register their physical identity ONCE on-chain using cryptographic commitments. 

Users can safely prove credentials (e.g., _"Age > 18"_ or _"Is Accredited Investor"_) to any Web3 dApp **without ever revealing their raw Personally Identifiable Information (PII)**.

## ✨ Key Features

- 🔒 **Zero-Data On-Chain**: Raw PII (Name, DOB, National ID) never touches the blockchain. Only salted `keccak256` hash commitments are stored.
- 🎟️ **Soulbound Tokens (SBTs)**: Verified identities are bound to a non-transferable ERC-721 token, proving humanity while preventing credential trading.
- ⚡ **Cryptographic Claims**: Generate constraint-based proofs locally (e.g. proof of age) and store only their commitments.
- 🔌 **Plug-and-Play dApp Verifier**: External dApps perform gas-less `staticCall` executions to verify a user's claim constraint returning `true` or `false`.
- 🔐 **Social Recovery**: Native 3-of-5 guardian recovery mechanisms in the registry if a wallet gets compromised.

---

## 🏗️ Architecture Stack

The system relies on 4 core Smart Contracts and an off-chain computational frontend working in tandem:

| Component | Role | Security |
| :--- | :--- | :--- |
| **`TrustedIssuer.sol`** | Whitelist of authorized KYC providers. | _Governed by DAO admin._ |
| **`IdentityRegistry.sol`** | Stores root commitments & mints SBTs. | _ReentrancyGuard, non-transferrable rules._ |
| **`ClaimVerifier.sol`** | Evaluates and stores specific claims. | _Expiry limits, reputation scoring._ |
| **`AccessController.sol`**| User consent & selective disclosure. | _Strict Per-dApp / Per-Claim granularity._ |

### 🧠 How Commitments Work
1. **Frontend hashing**: Your Name, DOB, and National ID are hashed locally: `keccak256(Name + DOB + ID + Salt)`.
2. **Commitment Submission**: Only the resulting hash is broadcasted to the network.
3. **ZK-Style Claims**: To prove a constraint like "Age > 18" without revealing DOB, the frontend calculates exact age locally. If valid, it generates `keccak256(DOB + ClaimType + Salt)`. The smart contract independently verifies that a trusted KYC issuer signed this newly created hash.

---

## 🚀 Quick Start (Local Development)

### 1. Install Dependencies
Clone the repository and install packages across the stack.
```bash
# Install root (Hardhat) dependencies
npm install

# Install Frontend (Vite) dependencies
cd frontend
npm install
```

### 2. Startup Local Nodes
Open a new terminal window and spin up the Hardhat node:
```bash
npx hardhat node
```

### 3. Deploy Contracts
Deploy the protocol locally. _(This script automatically pipes deployed ABIs and addresses to your frontend.)_
```bash
npx hardhat run scripts/deploy.js --network localhost
```

### 4. Launch the Frontend
Start the stunning glassmorphism dashboard:
```bash
cd frontend
npm run dev
```

### 5. Using the App via MetaMask
- Set MetaMask to **Localhost 8545**.
- Import Hardhat **Account #1** (or any other account except #0) into MetaMask to test.
- _Note: Account #0 is simulated as the trusted enterprise KYC authority in local environments generating signatures._

---

## 🧪 Testing

Comprehensive Chai/Hardhat testing covering malicious signatures, Reentrancy, Expired Claims, Double Registration, and Access Guardrails.

```bash
npx hardhat test
npx hardhat coverage
```

## 📜 License
This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
