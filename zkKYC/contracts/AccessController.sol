// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title AccessController
 * @author zkKYC Team
 * @notice Manages role-based access and selective claim disclosure.
 * @dev Users grant dApps permission to verify specific claim types.
 *      A dApp can only call verifyClaim if the user has granted it access
 *      to that particular claim type.
 */
contract AccessController {
    // ──────────────────────────────────────────────
    //  Enums
    // ──────────────────────────────────────────────

    /// @notice Claim categories that can be selectively disclosed
    enum ClaimType {
        AGE_ABOVE_18,
        AGE_ABOVE_21,
        IS_CITIZEN,
        IS_ACCREDITED_INVESTOR,
        NOT_SANCTIONED,
        UNIQUE_HUMAN
    }

    /// @notice System roles
    enum Role {
        USER,
        VERIFIER,
        ISSUER,
        ADMIN
    }

    // ──────────────────────────────────────────────
    //  State
    // ──────────────────────────────────────────────

    /// @notice user → dApp → ClaimType → allowed
    mapping(address => mapping(address => mapping(ClaimType => bool)))
        private _accessGrants;

    /// @notice user → list of dApps granted access (for enumeration)
    mapping(address => address[]) private _grantedDApps;

    /// @notice user → dApp → whether any grant exists (dedup helper)
    mapping(address => mapping(address => bool)) private _hasDAppEntry;

    /// @notice address → Role
    mapping(address => Role) private _roles;

    /// @notice Contract admin (deployer)
    address public admin;

    // ──────────────────────────────────────────────
    //  Events
    // ──────────────────────────────────────────────

    event AccessGranted(
        address indexed user,
        address indexed dApp,
        ClaimType[] allowedClaims,
        uint256 timestamp
    );

    event AccessRevoked(
        address indexed user,
        address indexed dApp,
        uint256 timestamp
    );

    event RoleAssigned(
        address indexed account,
        Role role,
        uint256 timestamp
    );

    // ──────────────────────────────────────────────
    //  Errors
    // ──────────────────────────────────────────────

    error OnlyAdmin();
    error InvalidAddress();
    error EmptyClaimList();

    // ──────────────────────────────────────────────
    //  Modifiers
    // ──────────────────────────────────────────────

    modifier onlyAdmin() {
        if (msg.sender != admin) revert OnlyAdmin();
        _;
    }

    // ──────────────────────────────────────────────
    //  Constructor
    // ──────────────────────────────────────────────

    constructor() {
        admin = msg.sender;
        _roles[msg.sender] = Role.ADMIN;
    }

    // ──────────────────────────────────────────────
    //  Role Management
    // ──────────────────────────────────────────────

    /**
     * @notice Assigns a role to an address.
     * @param account The address to assign the role to.
     * @param role The role to assign.
     */
    function assignRole(address account, Role role) external onlyAdmin {
        if (account == address(0)) revert InvalidAddress();
        _roles[account] = role;
        emit RoleAssigned(account, role, block.timestamp);
    }

    /**
     * @notice Returns the role of an address.
     * @param account The address to query.
     * @return The Role enum value.
     */
    function getRole(address account) external view returns (Role) {
        return _roles[account];
    }

    // ──────────────────────────────────────────────
    //  Access Grant / Revoke
    // ──────────────────────────────────────────────

    /**
     * @notice Grants a dApp permission to verify specific claim types for the caller.
     * @param dApp The dApp address.
     * @param allowedClaims Array of claim types the dApp is allowed to verify.
     */
    function grantAccess(
        address dApp,
        ClaimType[] calldata allowedClaims
    ) external {
        if (dApp == address(0)) revert InvalidAddress();
        if (allowedClaims.length == 0) revert EmptyClaimList();

        for (uint256 i = 0; i < allowedClaims.length; i++) {
            _accessGrants[msg.sender][dApp][allowedClaims[i]] = true;
        }

        // Track dApp in user's list (avoid duplicates)
        if (!_hasDAppEntry[msg.sender][dApp]) {
            _grantedDApps[msg.sender].push(dApp);
            _hasDAppEntry[msg.sender][dApp] = true;
        }

        emit AccessGranted(msg.sender, dApp, allowedClaims, block.timestamp);
    }

    /**
     * @notice Revokes ALL access for a dApp from the caller.
     * @param dApp The dApp address to revoke access from.
     */
    function revokeAccess(address dApp) external {
        if (dApp == address(0)) revert InvalidAddress();

        // Revoke all claim types
        for (uint256 i = 0; i <= uint256(type(ClaimType).max); i++) {
            _accessGrants[msg.sender][dApp][ClaimType(i)] = false;
        }

        emit AccessRevoked(msg.sender, dApp, block.timestamp);
    }

    /**
     * @notice Checks if a dApp has access to verify a specific claim for a user.
     * @param dApp The dApp address.
     * @param user The user address.
     * @param claimType The claim type to check.
     * @return True if the dApp is allowed to verify this claim for this user.
     */
    function hasAccess(
        address dApp,
        address user,
        ClaimType claimType
    ) external view returns (bool) {
        return _accessGrants[user][dApp][claimType];
    }

    // ──────────────────────────────────────────────
    //  View Helpers
    // ──────────────────────────────────────────────

    /**
     * @notice Returns all dApp addresses granted access by a user.
     * @param user The user address.
     * @return Array of dApp addresses.
     */
    function getGrantedDApps(
        address user
    ) external view returns (address[] memory) {
        return _grantedDApps[user];
    }

    /**
     * @notice Checks which claim types a dApp is allowed for a given user.
     * @param user The user address.
     * @param dApp The dApp address.
     * @return claimAccess Array of 6 booleans corresponding to each ClaimType.
     */
    function getDAppPermissions(
        address user,
        address dApp
    ) external view returns (bool[6] memory claimAccess) {
        for (uint256 i = 0; i <= uint256(type(ClaimType).max); i++) {
            claimAccess[i] = _accessGrants[user][dApp][ClaimType(i)];
        }
    }
}
