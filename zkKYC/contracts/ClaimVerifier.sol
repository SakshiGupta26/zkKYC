// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "./IdentityRegistry.sol";
import "./AccessController.sol";

/**
 * @title ClaimVerifier
 * @author zkKYC Team
 * @notice Privacy-preserving claim verification using cryptographic commitments.
 * @dev Simulates ZK-style proofs: users submit commitment hashes of their claims
 *      off-chain and the contract only stores/verifies commitments.
 *
 * Architecture:
 *   1. User computes proof offline: keccak256(data + claimType + salt)
 *   2. A trusted issuer signs the proof commitment off-chain.
 *   3. User calls submitClaim() with proof hash, issuer signature, and expiry.
 *   4. dApps call verifyClaim() — returns bool ONLY, zero data exposed.
 *
 * The DOB, nationality, or any raw attribute NEVER reaches the blockchain.
 */
contract ClaimVerifier is ReentrancyGuard {
    // ──────────────────────────────────────────────
    //  Types
    // ──────────────────────────────────────────────

    /// @notice Claim type categories
    enum ClaimType {
        AGE_ABOVE_18,
        AGE_ABOVE_21,
        IS_CITIZEN,
        IS_ACCREDITED_INVESTOR,
        NOT_SANCTIONED,
        UNIQUE_HUMAN
    }

    /// @notice On-chain claim record
    struct Claim {
        bytes32 proofHash;          // keccak256 commitment of the claim proof
        ClaimType claimType;        // category of claim
        uint256 submittedAt;        // block.timestamp when submitted
        uint256 expiresAt;          // block.timestamp when claim expires
        bool isActive;              // whether claim is currently active
        address verifiedBy;         // issuer who certified this claim
    }

    /// @notice Delegation record — allows an app to auto-renew claims
    struct Delegation {
        address delegate;           // address allowed to renew
        ClaimType claimType;        // which claim type they can renew
        bool isActive;              // whether delegation is active
    }

    // ──────────────────────────────────────────────
    //  State
    // ──────────────────────────────────────────────

    /// @notice Reference to the IdentityRegistry contract
    IdentityRegistry public identityRegistry;

    /// @notice Reference to the AccessController contract
    AccessController public accessController;

    /// @notice user → claimType → Claim
    mapping(address => mapping(ClaimType => Claim)) private _claims;

    /// @notice user → number of active claims
    mapping(address => uint256) private _claimCount;

    /// @notice user → delegate → ClaimType → Delegation
    mapping(address => mapping(address => mapping(ClaimType => Delegation)))
        private _delegations;

    /// @notice Reputation scores built from verified claims
    mapping(address => uint256) private _reputationScores;

    /// @notice Points awarded per claim type for reputation
    mapping(ClaimType => uint256) private _claimReputationPoints;

    // ──────────────────────────────────────────────
    //  Events
    // ──────────────────────────────────────────────

    event ClaimSubmitted(
        address indexed user,
        ClaimType indexed claimType,
        bytes32 proofHash,
        uint256 expiresAt,
        uint256 timestamp
    );

    event ClaimVerified(
        address indexed user,
        ClaimType indexed claimType,
        address indexed verifier,
        bool result,
        uint256 timestamp
    );

    event ClaimExpired(
        address indexed user,
        ClaimType indexed claimType,
        uint256 timestamp
    );

    event ClaimRevoked(
        address indexed user,
        ClaimType indexed claimType,
        uint256 timestamp
    );

    event ClaimDelegated(
        address indexed user,
        address indexed delegate,
        ClaimType claimType,
        uint256 timestamp
    );

    event DelegationRevoked(
        address indexed user,
        address indexed delegate,
        ClaimType claimType,
        uint256 timestamp
    );

    event ReputationUpdated(
        address indexed user,
        uint256 newScore,
        uint256 timestamp
    );

    // ──────────────────────────────────────────────
    //  Errors
    // ──────────────────────────────────────────────

    error IdentityNotVerified();
    error InvalidProofHash();
    error InvalidExpiry();
    error ClaimAlreadyActive();
    error ClaimNotFound();
    error ClaimHasExpired();
    error AccessDenied();
    error InvalidSignature();
    error IssuerNotTrusted();
    error NotDelegateForClaim();
    error DelegationNotActive();
    error InvalidAddress();

    // ──────────────────────────────────────────────
    //  Constructor
    // ──────────────────────────────────────────────

    /**
     * @param identityRegistryAddress Address of the deployed IdentityRegistry.
     * @param accessControllerAddress Address of the deployed AccessController.
     */
    constructor(
        address identityRegistryAddress,
        address accessControllerAddress
    ) {
        identityRegistry = IdentityRegistry(identityRegistryAddress);
        accessController = AccessController(accessControllerAddress);

        // Default reputation points per claim type
        _claimReputationPoints[ClaimType.AGE_ABOVE_18] = 10;
        _claimReputationPoints[ClaimType.AGE_ABOVE_21] = 10;
        _claimReputationPoints[ClaimType.IS_CITIZEN] = 15;
        _claimReputationPoints[ClaimType.IS_ACCREDITED_INVESTOR] = 25;
        _claimReputationPoints[ClaimType.NOT_SANCTIONED] = 20;
        _claimReputationPoints[ClaimType.UNIQUE_HUMAN] = 30;
    }

    // ──────────────────────────────────────────────
    //  Core Claim Functions
    // ──────────────────────────────────────────────

    /**
     * @notice Submits a privacy-preserving claim with an issuer-signed proof.
     * @dev The proofHash is a keccak256 commitment computed off-chain.
     *      The issuer signature attests that the claim data is valid.
     * @param claimType The type of claim being made.
     * @param proofHash The keccak256 commitment of the claim proof.
     * @param expiresAt The Unix timestamp when this claim expires.
     * @param issuerSignature EIP-191 signature from a trusted issuer.
     */
    function submitClaim(
        ClaimType claimType,
        bytes32 proofHash,
        uint256 expiresAt,
        bytes memory issuerSignature
    ) external nonReentrant {
        if (!identityRegistry.isVerified(msg.sender))
            revert IdentityNotVerified();
        if (proofHash == bytes32(0)) revert InvalidProofHash();
        if (expiresAt <= block.timestamp) revert InvalidExpiry();

        // Verify issuer signature over (proofHash, user, claimType)
        bytes32 messageHash = keccak256(
            abi.encodePacked(proofHash, msg.sender, uint8(claimType))
        );
        bytes32 ethSignedHash = _toEthSignedMessageHash(messageHash);
        address recoveredIssuer = _recoverSigner(
            ethSignedHash,
            issuerSignature
        );

        if (
            !IdentityRegistry(identityRegistry)
                .trustedIssuerContract()
                .isIssuerTrusted(recoveredIssuer)
        ) revert IssuerNotTrusted();

        // If there's an existing active claim of this type, decrement count
        Claim storage existingClaim = _claims[msg.sender][claimType];
        if (existingClaim.isActive) {
            // Renewing — subtract old reputation before adding new
            _reputationScores[msg.sender] -= _claimReputationPoints[
                claimType
            ];
        } else {
            _claimCount[msg.sender]++;
        }

        // Store the claim
        _claims[msg.sender][claimType] = Claim({
            proofHash: proofHash,
            claimType: claimType,
            submittedAt: block.timestamp,
            expiresAt: expiresAt,
            isActive: true,
            verifiedBy: recoveredIssuer
        });

        // Update reputation
        _reputationScores[msg.sender] += _claimReputationPoints[claimType];

        emit ClaimSubmitted(
            msg.sender,
            claimType,
            proofHash,
            expiresAt,
            block.timestamp
        );
        emit ReputationUpdated(
            msg.sender,
            _reputationScores[msg.sender],
            block.timestamp
        );
    }

    /**
     * @notice Allows a delegate to renew a claim on behalf of a user.
     * @param user The user whose claim is being renewed.
     * @param claimType The claim type to renew.
     * @param proofHash New proof hash for the renewed claim.
     * @param expiresAt New expiry timestamp.
     * @param issuerSignature Issuer signature over the new proof.
     */
    function renewClaimAsDelegate(
        address user,
        ClaimType claimType,
        bytes32 proofHash,
        uint256 expiresAt,
        bytes memory issuerSignature
    ) external nonReentrant {
        Delegation storage delegation = _delegations[user][msg.sender][
            claimType
        ];
        if (!delegation.isActive) revert NotDelegateForClaim();
        if (!identityRegistry.isVerified(user))
            revert IdentityNotVerified();
        if (proofHash == bytes32(0)) revert InvalidProofHash();
        if (expiresAt <= block.timestamp) revert InvalidExpiry();

        // Verify issuer signature
        bytes32 messageHash = keccak256(
            abi.encodePacked(proofHash, user, uint8(claimType))
        );
        bytes32 ethSignedHash = _toEthSignedMessageHash(messageHash);
        address recoveredIssuer = _recoverSigner(
            ethSignedHash,
            issuerSignature
        );

        if (
            !identityRegistry.trustedIssuerContract().isIssuerTrusted(
                recoveredIssuer
            )
        ) revert IssuerNotTrusted();

        // Update claim
        _claims[user][claimType] = Claim({
            proofHash: proofHash,
            claimType: claimType,
            submittedAt: block.timestamp,
            expiresAt: expiresAt,
            isActive: true,
            verifiedBy: recoveredIssuer
        });

        emit ClaimSubmitted(
            user,
            claimType,
            proofHash,
            expiresAt,
            block.timestamp
        );
    }

    /**
     * @notice Verifies a claim for a user — returns ONLY true/false.
     * @dev This is what dApps call. Zero personal data is exposed.
     *      Requires the dApp to have been granted access by the user.
     * @param user The user address to verify.
     * @param claimType The claim type to verify.
     * @return isValid True if the claim exists, is active, and hasn't expired.
     */
    function verifyClaim(
        address user,
        ClaimType claimType
    ) external returns (bool isValid) {
        // Check access control — dApp must have permission
        if (
            !accessController.hasAccess(
                msg.sender,
                user,
                AccessController.ClaimType(uint8(claimType))
            )
        ) revert AccessDenied();

        Claim storage claim = _claims[user][claimType];

        if (!claim.isActive) {
            isValid = false;
        } else if (block.timestamp > claim.expiresAt) {
            // Mark expired claim
            claim.isActive = false;
            _claimCount[user]--;
            _reputationScores[user] -= _claimReputationPoints[claimType];
            isValid = false;
            emit ClaimExpired(user, claimType, block.timestamp);
        } else {
            isValid = true;
        }

        emit ClaimVerified(
            user,
            claimType,
            msg.sender,
            isValid,
            block.timestamp
        );

        return isValid;
    }

    /**
     * @notice Batch-verifies multiple claims in a single transaction.
     * @dev Gas-efficient for DeFi protocols needing multiple checks.
     * @param user The user address.
     * @param claimTypes Array of claim types to verify.
     * @return results Array of booleans matching each claim type.
     */
    function batchVerifyClaims(
        address user,
        ClaimType[] calldata claimTypes
    ) external returns (bool[] memory results) {
        results = new bool[](claimTypes.length);

        for (uint256 i = 0; i < claimTypes.length; i++) {
            // Check access for each claim type
            bool hasPermission = accessController.hasAccess(
                msg.sender,
                user,
                AccessController.ClaimType(uint8(claimTypes[i]))
            );

            if (!hasPermission) {
                results[i] = false;
                continue;
            }

            Claim storage claim = _claims[user][claimTypes[i]];

            if (!claim.isActive) {
                results[i] = false;
            } else if (block.timestamp > claim.expiresAt) {
                claim.isActive = false;
                _claimCount[user]--;
                _reputationScores[user] -= _claimReputationPoints[
                    claimTypes[i]
                ];
                results[i] = false;
                emit ClaimExpired(user, claimTypes[i], block.timestamp);
            } else {
                results[i] = true;
            }

            emit ClaimVerified(
                user,
                claimTypes[i],
                msg.sender,
                results[i],
                block.timestamp
            );
        }

        return results;
    }

    /**
     * @notice Users can manually revoke one of their claims.
     * @param claimType The claim type to revoke.
     */
    function revokeClaim(ClaimType claimType) external nonReentrant {
        Claim storage claim = _claims[msg.sender][claimType];
        if (!claim.isActive) revert ClaimNotFound();

        claim.isActive = false;
        _claimCount[msg.sender]--;
        _reputationScores[msg.sender] -= _claimReputationPoints[claimType];

        emit ClaimRevoked(msg.sender, claimType, block.timestamp);
        emit ReputationUpdated(
            msg.sender,
            _reputationScores[msg.sender],
            block.timestamp
        );
    }

    // ──────────────────────────────────────────────
    //  Delegation
    // ──────────────────────────────────────────────

    /**
     * @notice Delegates claim renewal rights to a trusted app.
     * @param delegate The delegate address.
     * @param claimType The claim type they can renew.
     */
    function delegateClaim(
        address delegate,
        ClaimType claimType
    ) external {
        if (delegate == address(0)) revert InvalidAddress();

        _delegations[msg.sender][delegate][claimType] = Delegation({
            delegate: delegate,
            claimType: claimType,
            isActive: true
        });

        emit ClaimDelegated(
            msg.sender,
            delegate,
            claimType,
            block.timestamp
        );
    }

    /**
     * @notice Revokes a claim delegation.
     * @param delegate The delegate address.
     * @param claimType The claim type to revoke delegation for.
     */
    function revokeDelegation(
        address delegate,
        ClaimType claimType
    ) external {
        _delegations[msg.sender][delegate][claimType].isActive = false;

        emit DelegationRevoked(
            msg.sender,
            delegate,
            claimType,
            block.timestamp
        );
    }

    // ──────────────────────────────────────────────
    //  View Functions
    // ──────────────────────────────────────────────

    /**
     * @notice Returns claim details for a user (public — proofHash is a commitment).
     * @param user The user address.
     * @param claimType The claim type to query.
     * @return The Claim struct.
     */
    function getClaim(
        address user,
        ClaimType claimType
    ) external view returns (Claim memory) {
        return _claims[user][claimType];
    }

    /**
     * @notice Returns the number of active claims for a user.
     * @param user The user address.
     * @return The active claim count.
     */
    function getClaimCount(address user) external view returns (uint256) {
        return _claimCount[user];
    }

    /**
     * @notice Returns the reputation score for a user.
     * @param user The user address.
     * @return The reputation score.
     */
    function getReputationScore(
        address user
    ) external view returns (uint256) {
        return _reputationScores[user];
    }

    /**
     * @notice Checks if a claim is expired (view-only, doesn't mutate state).
     * @param user The user address.
     * @param claimType The claim type.
     * @return True if the claim has expired.
     */
    function isClaimExpired(
        address user,
        ClaimType claimType
    ) external view returns (bool) {
        Claim storage claim = _claims[user][claimType];
        if (!claim.isActive) return true;
        return block.timestamp > claim.expiresAt;
    }

    /**
     * @notice Checks if a delegation is active.
     * @param user The user address.
     * @param delegate The delegate address.
     * @param claimType The claim type.
     * @return True if the delegation is active.
     */
    function isDelegationActive(
        address user,
        address delegate,
        ClaimType claimType
    ) external view returns (bool) {
        return _delegations[user][delegate][claimType].isActive;
    }

    // ──────────────────────────────────────────────
    //  Internal Helpers
    // ──────────────────────────────────────────────

    function _toEthSignedMessageHash(
        bytes32 hash
    ) internal pure returns (bytes32) {
        return keccak256(
            abi.encodePacked("\x19Ethereum Signed Message:\n32", hash)
        );
    }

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
