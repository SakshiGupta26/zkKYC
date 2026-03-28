import { ethers } from 'ethers';

/**
 * Takes user PII, returns a hash commitment.
 * The PII (name, dob, nationalId) NEVER leaves the browser.
 */
export function generateIdentityHash(name, dob, nationalId) {
  // Generate a random 32-byte salt and convert to hex string
  const salt = ethers.hexlify(ethers.randomBytes(32));
  
  // Encode the PII data matching the Solidity struct types
  const encodedData = ethers.AbiCoder.defaultAbiCoder().encode(
    ['string', 'string', 'string', 'bytes32'],
    [name, dob, nationalId, salt]
  );
  
  // Keccak256 hash forms our commitment sent to the registry
  const commitment = ethers.keccak256(encodedData);
  
  // Return the commitment and salt (salt should be stored in localStorage)
  return { commitment, salt };
}
