import { ethers } from 'ethers';

// Matches the Solidity ClaimVerifier.ClaimType Enum
export const ClaimType = {
  AGE_ABOVE_18: 0,
  AGE_ABOVE_21: 1,
  IS_CITIZEN: 2,
  IS_ACCREDITED_INVESTOR: 3,
  NOT_SANCTIONED: 4,
  UNIQUE_HUMAN: 5,
};

/**
 * Generates an age proof commitment. The raw DOB is never exposed.
 * Uses salt stored by the user securely.
 */
export function generateAgeProof(dob, claimType, salt) {
  const dobTimestamp = new Date(dob).getTime() / 1000;
  const age = (Date.now() / 1000 - dobTimestamp) / (365.25 * 24 * 3600);
  
  if (claimType === ClaimType.AGE_ABOVE_18 && age < 18) {
    throw new Error('Age requirement (> 18) not met');
  }
  if (claimType === ClaimType.AGE_ABOVE_21 && age < 21) {
    throw new Error('Age requirement (> 21) not met');
  }

  // The proof is a keccak256 hash of (DOB str, ClaimType, UserSalt)
  const encodedData = ethers.AbiCoder.defaultAbiCoder().encode(
    ['string', 'uint8', 'bytes32'],
    [dob, claimType, salt]
  );

  return ethers.keccak256(encodedData);
}

/**
 * Generates an accredited investor proof commitment.
 */
export function generateAccreditedProof(annualIncome, netWorth, salt) {
  if (annualIncome < 200000 && netWorth < 1000000) {
    throw new Error('Income or Net Worth requirements not met for Accredited status');
  }

  const encodedData = ethers.AbiCoder.defaultAbiCoder().encode(
    ['string', 'uint8', 'bytes32'],
    ['IS_ACCREDITED', ClaimType.IS_ACCREDITED_INVESTOR, salt]
  );

  return ethers.keccak256(encodedData);
}

/**
 * Generates an IS_CITIZEN proof commitment.
 */
export function generateCitizenProof(countryId, salt) {
  const encodedData = ethers.AbiCoder.defaultAbiCoder().encode(
    ['string', 'uint8', 'bytes32'],
    [countryId, ClaimType.IS_CITIZEN, salt]
  );

  return ethers.keccak256(encodedData);
}
