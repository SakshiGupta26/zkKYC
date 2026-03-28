import React, { useState } from 'react';
import { useWeb3 } from '../context/Web3Context';
import { ethers } from 'ethers';
import addresses from '../contracts/addresses.json';
import ClaimVerifierABI from '../contracts/ClaimVerifier.json';
import { ShieldCheck, UserCheck, AlertOctagon, Check, Search } from 'lucide-react';
import { ClaimType } from '../utils/proofUtils';

const CLAIM_NAMES = {
  [ClaimType.AGE_ABOVE_18]: 'Age > 18',
  [ClaimType.AGE_ABOVE_21]: 'Age > 21',
  [ClaimType.IS_CITIZEN]: 'Is Citizen',
  [ClaimType.IS_ACCREDITED_INVESTOR]: 'Accredited Investor',
  [ClaimType.NOT_SANCTIONED]: 'Not Sanctioned',
  [ClaimType.UNIQUE_HUMAN]: 'Unique Human'
};

export default function VerifyAccess() {
  const { provider, signer } = useWeb3();
  const [address, setAddress] = useState('');
  const [claimType, setClaimType] = useState(ClaimType.AGE_ABOVE_18);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleVerify = async (e) => {
    e.preventDefault();
    if (!signer) return setError('Wallet not connected');
    
    setLoading(true);
    setResult(null);
    setError('');

    try {
      const contract = new ethers.Contract(
        addresses.contracts.ClaimVerifier,
        ClaimVerifierABI.abi,
        signer
      );

      // We use staticCall to simulate the transaction and get the return value without spending gas
      const isValid = await contract.verifyClaim.staticCall(address, claimType);
      
      setResult(isValid);
    } catch (err) {
      console.error(err);
      if (err.message.includes('AccessDenied') || (err.data && err.data.includes('AccessDenied'))) {
        setError('Access Denied. User has not granted your dApp permission to view this claim.');
      } else {
        setError(err.reason || err.message || 'Verification failed');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-dark-800/80 rounded-3xl border border-gray-800 p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="text-2xl font-bold mb-1">dApp Verifier Dashboard</h2>
          <p className="text-gray-400 text-sm">Verify user credentials cryptographically.</p>
        </div>
        <div className="w-12 h-12 bg-blue-500/20 rounded-full flex items-center justify-center">
          <ShieldCheck className="text-blue-500 w-6 h-6" />
        </div>
      </div>

      <form onSubmit={handleVerify} className="space-y-6">
        <div>
          <label className="text-sm font-medium text-gray-400 mb-2 block">User Wallet Address</label>
          <div className="relative">
            <Search className="absolute left-4 top-3.5 text-gray-500 w-5 h-5" />
            <input
              type="text"
              required
              className="w-full bg-dark-900 border border-gray-700 rounded-xl pl-12 pr-4 py-3 text-white focus:ring-2 focus:ring-primary-500/50 outline-none"
              placeholder="0x..."
              value={address}
              onChange={e => setAddress(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label className="text-sm font-medium text-gray-400 mb-2 block">Required Claim</label>
          <select
            value={claimType}
            onChange={e => setClaimType(Number(e.target.value))}
            className="w-full bg-dark-900 border border-gray-700 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-primary-500/50 outline-none"
          >
            {Object.entries(CLAIM_NAMES).map(([val, name]) => (
              <option key={val} value={val}>{name}</option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          disabled={loading || !address}
          className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-3.5 rounded-xl transition-all shadow-lg active:scale-[0.98] disabled:opacity-50"
        >
          {loading ? 'Verifying on-chain...' : 'Verify Credential Status'}
        </button>

        {error && (
          <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-red-500 text-sm flex items-center gap-3 mt-4">
            <AlertOctagon className="w-5 h-5 shrink-0" />
            <p>{error}</p>
          </div>
        )}

        {result !== null && (
          <div className={`mt-6 p-6 rounded-2xl border flex items-center gap-4 ${
             result ? 'bg-green-500/10 border-green-500/20 text-green-400' 
                    : 'bg-red-500/10 border-red-500/20 text-red-400'
          }`}>
             <div className={`p-3 rounded-full ${result ? 'bg-green-500/20' : 'bg-red-500/20'}`}>
                {result ? <Check className="w-8 h-8"/> : <AlertOctagon className="w-8 h-8"/>}
             </div>
             <div>
               <h3 className="text-xl font-bold mb-1">{result ? 'Claim Validated' : 'Claim Invalid / Expired'}</h3>
               <p className="text-sm opacity-80">
                 {result 
                   ? 'The cryptographic proof matches the registry and the claim has not expired.' 
                   : 'The user does not hold an active credential for this claim constraint.'}
               </p>
             </div>
          </div>
        )}
      </form>
    </div>
  );
}
