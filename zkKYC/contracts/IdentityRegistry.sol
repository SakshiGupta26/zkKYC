// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./TrustedIssuer.sol";

/**
 * @title IdentityRegistry
 * @author zkKYC Team
 * @notice Core identity storage — stores ONLY keccak256 commitments of user PII.
 *         Raw personal data NEVER touches the blockchain.
 * @dev Mints a non-transferable Soulbound Token (SBT) on registration.
 *      Supports social recovery via a 3-of-5 guardian scheme.
 *
 * Architecture:
 *   1. User hashes (name + dob + nationalId + salt) in their browser.
 *   2. A trusted issuer signs the hash off-chain after KYC verification.
 *   3. User calls registerIdentity() with hash + issuer signature.
 *   4. Contract verifies issuer is whitelisted, stores the commitment, mints SBT.
 */
contract IdentityRegistry is ERC721, ReentrancyGuard {
    // ──────────────────────────────────────────────
    //  Types
    // ──────────────────────────────────────────────

    /// @notice On-chain identity record — contains NO raw PII
    struct IdentityRecord {
        bytes32 identityHash;       // keccak256(name + dob + nationalId + salt)
        address owner;              // wallet that owns this identity
        uint256 registeredAt;       // block.timestamp of registration
        bool isVerified;            // true if currently verified
        address issuedBy;           // trusted issuer who verified the KYC
    }

    /// @notice Social recovery request
    struct RecoveryRequest {
        address newOwner;           // proposed new wallet
        uint256 approvalCount;      // number of guardian approvals
        uint256 initiatedAt;        // when recovery started
        bool executed;              // whether recovery completed
    }

    // ──────────────────────────────────────────────
    //  State
    // ──────────────────────────────────────────────

    /// @notice Reference to the TrustedIssuer whitelist contract
    TrustedIssuer public trustedIssuerContract;

    /// @notice user address → identity record
    mapping(address => IdentityRecord) private _identities;

    /// @notice identity hash → registered (prevent duplicate commitments)
    mapping(bytes32 => bool) private _hashRegistered;

    /// @notice Auto-incrementing token ID for SBT
    uint256 private _nextTokenId;

    /// @notice user address → SBT token ID
    mapping(address => uint256) private _sbtTokenIds;

    // ── Social Recovery ──

    /// @notice user → list of guardian addresses
    mapping(address => address[]) private _guardians;

    /// @notice user → guardian address → is guardian flag
    mapping(address => mapping(address => bool)) private _isGuardian;

    /// @notice user → active recovery request
    mapping(address => RecoveryRequest) private _recoveryRequests;

    /// @notice user → recovery nonce → guardian → voted
    mapping(address => mapping(uint256 => mapping(address => bool)))
        private _recoveryVotes;

    /// @notice user → recovery nonce (increments each new recovery attempt)
    mapping(address => uint256) private _recoveryNonce;

    /// @notice Required guardian approvals for recovery
    uint256 public constant RECOVERY_THRESHOLD = 3;

    /// @notice Maximum guardians a user can set
    uint256 public constant MAX_GUARDIANS = 5;

    // ──────────────────────────────────────────────
    //  Events
    // ──────────────────────────────────────────────

    event IdentityRegistered(
        address indexed owner,
        bytes32 identityHash,
        address indexed issuer,
        uint256 tokenId,
        uint256 timestamp
    );

    event IdentityRevoked(
        address indexed owner,
        uint256 timestamp
    );

    event GuardiansSet(
        address indexed owner,
        address[] guardians,
        uint256 timestamp
    );

    event RecoveryInitiated(
        address indexed oldOwner,
        address indexed newOwner,
        address indexed initiator,
        uint256 timestamp
    );

    event RecoveryApproved(
        address indexed oldOwner,
        address indexed guardian,
        uint256 approvalCount,
        uint256 timestamp
    );

    event RecoveryExecuted(
        address indexed oldOwner,
        address indexed newOwner,
        uint256 timestamp
    );

    // ──────────────────────────────────────────────
    //  Errors
    // ──────────────────────────────────────────────

    error IdentityAlreadyRegistered();
    error IdentityNotRegistered();
    error HashAlreadyUsed();
    error InvalidHash();
    error IssuerNotTrusted();
    error InvalidSignature();
    error SoulboundTokenNonTransferable();
    error TooManyGuardians();
    error NotAGuardian();
    error RecoveryNotInitiated();
    error AlreadyVoted();
    error RecoveryAlreadyExecuted();
    error NoActiveRecovery();
    error InvalidAddress();
    error GuardianCountBelowThreshold();

    // ──────────────────────────────────────────────
    //  Constructor
    // ──────────────────────────────────────────────

    /**
     * @param trustedIssuerAddress Address of the deployed TrustedIssuer contract.
     */
    constructor(
        address trustedIssuerAddress
    ) ERC721("zkKYC Soulbound Identity", "ZKID") {
        trustedIssuerContract = TrustedIssuer(trustedIssuerAddress);
        _nextTokenId = 1;
    }

    // ──────────────────────────────────────────────
    //  Core Identity Functions
    // ──────────────────────────────────────────────

    /**
     * @notice Registers a new on-chain identity commitment.
     * @dev The caller provides a keccak256 hash (computed off-chain) and an
     *      EIP-191 signature from a trusted issuer proving KYC was done.
     * @param identityHash keccak256(name + dob + nationalId + salt)
     * @param issuerSignature EIP-191 signature from a trusted issuer over the hash + user address.
     */
    function registerIdentity(
        bytes32 identityHash,
        bytes memory issuerSignature
    ) external nonReentrant {
        if (identityHash == bytes32(0)) revert InvalidHash();
        if (_identities[msg.sender].isVerified)
            revert IdentityAlreadyRegistered();
        if (_hashRegistered[identityHash]) revert HashAlreadyUsed();

        // Recover the issuer address from the signature
        bytes32 messageHash = keccak256(
            abi.encodePacked(identityHash, msg.sender)
        );
        bytes32 ethSignedHash = _toEthSignedMessageHash(messageHash);
        address recoveredIssuer = _recoverSigner(
            ethSignedHash,
            issuerSignature
        );

        // Verify the signer is a trusted issuer
        if (!trustedIssuerContract.isIssuerTrusted(recoveredIssuer))
            revert IssuerNotTrusted();

        // Store identity record
        _identities[msg.sender] = IdentityRecord({
            identityHash: identityHash,
            owner: msg.sender,
            registeredAt: block.timestamp,
            isVerified: true,
            issuedBy: recoveredIssuer
        });

        _hashRegistered[identityHash] = true;

        // Mint Soulbound Token
        uint256 tokenId = _nextTokenId++;
        _sbtTokenIds[msg.sender] = tokenId;
        _mint(msg.sender, tokenId);

        emit IdentityRegistered(
            msg.sender,
            identityHash,
            recoveredIssuer,
            tokenId,
            block.timestamp
        );
    }

    /**
     * @notice Revokes the caller's identity and burns their SBT.
     */
    function revokeIdentity() external nonReentrant {
        if (!_identities[msg.sender].isVerified)
            revert IdentityNotRegistered();

        _identities[msg.sender].isVerified = false;

        // Burn the SBT
        uint256 tokenId = _sbtTokenIds[msg.sender];
        if (tokenId != 0) {
            _burn(tokenId);
            _sbtTokenIds[msg.sender] = 0;
        }

        emit IdentityRevoked(msg.sender, block.timestamp);
    }

    // ──────────────────────────────────────────────
    //  Social Recovery
    // ──────────────────────────────────────────────

    /**
     * @notice Sets guardians for social recovery (must set 3–5 guardians).
     * @param guardianAddresses List of guardian wallet addresses.
     */
    function setGuardians(
        address[] calldata guardianAddresses
    ) external {
        if (!_identities[msg.sender].isVerified)
            revert IdentityNotRegistered();
        if (guardianAddresses.length > MAX_GUARDIANS)
            revert TooManyGuardians();
        if (guardianAddresses.length < RECOVERY_THRESHOLD)
            revert GuardianCountBelowThreshold();

        // Clear old guardians
        address[] storage oldGuardians = _guardians[msg.sender];
        for (uint256 i = 0; i < oldGuardians.length; i++) {
            _isGuardian[msg.sender][oldGuardians[i]] = false;
        }
        delete _guardians[msg.sender];

        // Set new guardians
        for (uint256 i = 0; i < guardianAddresses.length; i++) {
            if (guardianAddresses[i] == address(0)) revert InvalidAddress();
            _guardians[msg.sender].push(guardianAddresses[i]);
            _isGuardian[msg.sender][guardianAddresses[i]] = true;
        }

        emit GuardiansSet(msg.sender, guardianAddresses, block.timestamp);
    }

    /**
     * @notice A guardian initiates recovery by proposing a new owner address.
     * @param identityOwner The address whose identity is being recovered.
     * @param newOwner The proposed new owner wallet.
     */
    function initiateRecovery(
        address identityOwner,
        address newOwner
    ) external {
        if (!_isGuardian[identityOwner][msg.sender]) revert NotAGuardian();
        if (newOwner == address(0)) revert InvalidAddress();

        uint256 nonce = _recoveryNonce[identityOwner];

        _recoveryRequests[identityOwner] = RecoveryRequest({
            newOwner: newOwner,
            approvalCount: 1,
            initiatedAt: block.timestamp,
            executed: false
        });

        _recoveryVotes[identityOwner][nonce][msg.sender] = true;

        emit RecoveryInitiated(
            identityOwner,
            newOwner,
            msg.sender,
            block.timestamp
        );
    }

    /**
     * @notice A guardian approves an active recovery request.
     * @param identityOwner The address whose identity is being recovered.
     */
    function approveRecovery(address identityOwner) external {
        if (!_isGuardian[identityOwner][msg.sender]) revert NotAGuardian();

        RecoveryRequest storage request = _recoveryRequests[identityOwner];
        if (request.newOwner == address(0)) revert NoActiveRecovery();
        if (request.executed) revert RecoveryAlreadyExecuted();

        uint256 nonce = _recoveryNonce[identityOwner];
        if (_recoveryVotes[identityOwner][nonce][msg.sender])
            revert AlreadyVoted();

        _recoveryVotes[identityOwner][nonce][msg.sender] = true;
        request.approvalCount++;

        emit RecoveryApproved(
            identityOwner,
            msg.sender,
            request.approvalCount,
            block.timestamp
        );

        // Auto-execute if threshold met
        if (request.approvalCount >= RECOVERY_THRESHOLD) {
            _executeRecovery(identityOwner);
        }
    }

    // ──────────────────────────────────────────────
    //  View Functions
    // ──────────────────────────────────────────────

    /**
     * @notice Checks whether an address has a verified identity.
     * @param user The user address to query.
     * @return True if the identity is registered and verified.
     */
    function isVerified(address user) external view returns (bool) {
        return _identities[user].isVerified;
    }

    /**
     * @notice Returns the full identity record for a user.
     * @param user The user address.
     * @return The IdentityRecord struct (contains NO raw PII).
     */
    function getIdentityRecord(
        address user
    ) external view returns (IdentityRecord memory) {
        return _identities[user];
    }

    /**
     * @notice Returns the SBT token ID for a user.
     * @param user The user address.
     * @return The token ID (0 if none).
     */
    function getSbtTokenId(address user) external view returns (uint256) {
        return _sbtTokenIds[user];
    }

    /**
     * @notice Returns the guardians for a user.
     * @param user The user address.
     * @return Array of guardian addresses.
     */
    function getGuardians(
        address user
    ) external view returns (address[] memory) {
        return _guardians[user];
    }

    /**
     * @notice Returns the active recovery request for a user.
     * @param user The user address.
     * @return The RecoveryRequest struct.
     */
    function getRecoveryRequest(
        address user
    ) external view returns (RecoveryRequest memory) {
        return _recoveryRequests[user];
    }

    // ──────────────────────────────────────────────
    //  SBT Override — Prevent Transfers
    // ──────────────────────────────────────────────

    /**
     * @dev Override _update to prevent token transfers.
     *      Minting (from == 0) and burning (to == 0) are allowed.
     */
    function _update(
        address to,
        uint256 tokenId,
        address auth
    ) internal override returns (address) {
        address from = _ownerOf(tokenId);

        // Allow minting and burning only — no transfers
        if (from != address(0) && to != address(0)) {
            revert SoulboundTokenNonTransferable();
        }

        return super._update(to, tokenId, auth);
    }

    // ──────────────────────────────────────────────
    //  Internal Helpers
    // ──────────────────────────────────────────────

    /**
     * @dev Executes the recovery — re-links identity to new address.
     */
    function _executeRecovery(address identityOwner) internal {
        RecoveryRequest storage request = _recoveryRequests[identityOwner];
        request.executed = true;

        address newOwner = request.newOwner;
        IdentityRecord storage record = _identities[identityOwner];

        // Transfer identity record to new owner
        _identities[newOwner] = IdentityRecord({
            identityHash: record.identityHash,
            owner: newOwner,
            registeredAt: record.registeredAt,
            isVerified: true,
            issuedBy: record.issuedBy
        });

        // Revoke old identity
        record.isVerified = false;

        // Burn old SBT, mint new one
        uint256 oldTokenId = _sbtTokenIds[identityOwner];
        if (oldTokenId != 0) {
            _burn(oldTokenId);
            _sbtTokenIds[identityOwner] = 0;
        }

        uint256 newTokenId = _nextTokenId++;
        _sbtTokenIds[newOwner] = newTokenId;
        _mint(newOwner, newTokenId);

        // Copy guardians to new owner
        address[] storage oldGuardians = _guardians[identityOwner];
        for (uint256 i = 0; i < oldGuardians.length; i++) {
            _guardians[newOwner].push(oldGuardians[i]);
            _isGuardian[newOwner][oldGuardians[i]] = true;
        }

        // Increment nonce
        _recoveryNonce[identityOwner]++;

        emit RecoveryExecuted(identityOwner, newOwner, block.timestamp);
    }

    /**
     * @dev Prefixes a hash with "\x19Ethereum Signed Message:\n32" for EIP-191.
     */
    function _toEthSignedMessageHash(
        bytes32 hash
    ) internal pure returns (bytes32) {
        return keccak256(
            abi.encodePacked("\x19Ethereum Signed Message:\n32", hash)
        );
    }

    /**
     * @dev Recovers the signer address from an ECDSA signature.
     */
    function _recoverSigner(
        bytes32 ethSignedHash,
        bytes memory signature
    ) internal pure returns (address) {
        if (signature.length != 65) revert InvalidSignature();

        bytes32 r;
        bytes32 s;
        uint8 v;

        assembly {
            r := mload(add(signature, 32))
            s := mload(add(signature, 64))
            v := byte(0, mload(add(signature, 96)))
        }

        if (v < 27) v += 27;
        if (v != 27 && v != 28) revert InvalidSignature();

        address signer = ecrecover(ethSignedHash, v, r, s);
        if (signer == address(0)) revert InvalidSignature();

        return signer;
    }
}
