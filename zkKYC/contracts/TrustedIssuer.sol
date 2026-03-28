// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title TrustedIssuer
 * @author zkKYC Team
 * @notice Manages a whitelist of authorized KYC issuers.
 * @dev Only the contract owner (governance address) can add or remove issuers.
 *      In production, ownership would transfer to a DAO governance contract.
 */
contract TrustedIssuer is Ownable {
    // ──────────────────────────────────────────────
    //  State
    // ──────────────────────────────────────────────

    /// @notice Information about a trusted issuer
    struct IssuerInfo {
        string name;
        bool isTrusted;
        uint256 addedAt;
    }

    /// @notice Mapping from issuer address to their info
    mapping(address => IssuerInfo) private _issuers;

    /// @notice Array of all issuer addresses (for enumeration)
    address[] private _issuerList;

    // ──────────────────────────────────────────────
    //  Events
    // ──────────────────────────────────────────────

    /// @notice Emitted when a new issuer is added to the whitelist
    event IssuerAdded(address indexed issuer, string name, uint256 addedAt);

    /// @notice Emitted when an issuer is removed from the whitelist
    event IssuerRemoved(address indexed issuer, uint256 removedAt);

    // ──────────────────────────────────────────────
    //  Errors
    // ──────────────────────────────────────────────

    error IssuerAlreadyTrusted(address issuer);
    error IssuerNotTrusted(address issuer);
    error InvalidIssuerAddress();
    error EmptyIssuerName();

    // ──────────────────────────────────────────────
    //  Constructor
    // ──────────────────────────────────────────────

    /**
     * @notice Deploys the TrustedIssuer contract and sets the deployer as owner.
     */
    constructor() Ownable(msg.sender) {}

    // ──────────────────────────────────────────────
    //  External Functions
    // ──────────────────────────────────────────────

    /**
     * @notice Adds a new issuer to the trusted whitelist.
     * @param issuerAddress The address of the KYC issuer.
     * @param issuerName A human-readable name for the issuer (e.g., "DigiLocker").
     */
    function addIssuer(
        address issuerAddress,
        string calldata issuerName
    ) external onlyOwner {
        if (issuerAddress == address(0)) revert InvalidIssuerAddress();
        if (bytes(issuerName).length == 0) revert EmptyIssuerName();
        if (_issuers[issuerAddress].isTrusted)
            revert IssuerAlreadyTrusted(issuerAddress);

        _issuers[issuerAddress] = IssuerInfo({
            name: issuerName,
            isTrusted: true,
            addedAt: block.timestamp
        });

        _issuerList.push(issuerAddress);

        emit IssuerAdded(issuerAddress, issuerName, block.timestamp);
    }

    /**
     * @notice Removes an issuer from the trusted whitelist.
     * @param issuerAddress The address of the issuer to remove.
     */
    function removeIssuer(address issuerAddress) external onlyOwner {
        if (!_issuers[issuerAddress].isTrusted)
            revert IssuerNotTrusted(issuerAddress);

        _issuers[issuerAddress].isTrusted = false;

        emit IssuerRemoved(issuerAddress, block.timestamp);
    }

    // ──────────────────────────────────────────────
    //  View Functions
    // ──────────────────────────────────────────────

    /**
     * @notice Checks whether an address is a trusted issuer.
     * @param issuerAddress The address to check.
     * @return True if the address is a trusted issuer, false otherwise.
     */
    function isIssuerTrusted(
        address issuerAddress
    ) external view returns (bool) {
        return _issuers[issuerAddress].isTrusted;
    }

    /**
     * @notice Returns full details about an issuer.
     * @param issuerAddress The address of the issuer.
     * @return The IssuerInfo struct.
     */
    function getIssuerInfo(
        address issuerAddress
    ) external view returns (IssuerInfo memory) {
        return _issuers[issuerAddress];
    }

    /**
     * @notice Returns the total count of issuers ever added.
     * @return The number of issuers in the list.
     */
    function getIssuerCount() external view returns (uint256) {
        return _issuerList.length;
    }

    /**
     * @notice Returns issuer address at a given index.
     * @param index The index in the issuer list.
     * @return The issuer address at that index.
     */
    function getIssuerAtIndex(
        uint256 index
    ) external view returns (address) {
        return _issuerList[index];
    }
}
