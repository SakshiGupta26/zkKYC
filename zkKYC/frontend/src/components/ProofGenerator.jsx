import React, { useState } from 'react';
import { useWeb3 } from '../context/Web3Context';
import { ethers } from 'ethers';
import addresses from '../contracts/addresses.json';
import ClaimVerifierABI from '../contracts/ClaimVerifier.json';
import { generateAgeProof, ClaimType } from '../utils/proofUtils';
import { FileBadge, Lock, ArrowRight, Loader2 } from 'lucide-react';

const MOCK_ISSUER_PKEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';

export default function ProofGenerator() {
  const { signer, account } = useWeb3();
  const [claimType, setClaimType] = useState(ClaimType.AGE_ABOVE_18);
  const [dob, setDob] = useState('');
  const [salt, setSalt] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  // Load salt from local storage automatically
  React.useEffect(() => {
    if (account) {
      const savedSalt = localStorage.getItem(`zkkyc_salt_${account.toLowerCase()}`);
      if (savedSalt) setSalt(savedSalt);
    }
  }, [account]);

  const generateAndSubmit = async (e) => {
    e.preventDefault();
    if (!signer || !account) return setError('Connect wallet first.');
    if (!salt) return setError('Missing identity salt. Please register first or provide your saved salt.');

    setLoading(true);
    setError('');
    
    try {
      setStatus('Computing zk-proof locally...');
      // 1. Generate Proof locally 
      // For demo, we are showing AGE proofs using the DOB
      const proofHash = generateAgeProof(dob, Number(claimType), salt);

      // 2. Mock Issuer backend signature (attesting the proof is valid based on previous KYC)
      setStatus('Requesting Issuer Signature...');
      const mockIssuerWallet = new ethers.Wallet(MOCK_ISSUER_PKEY);
      const messageHash = ethers.keccak256(
        ethers.solidityPacked(
          ['bytes32', 'address', 'uint8'],
          [proofHash, account, Number(claimType)]
        )
      );
      await new Promise(r => setTimeout(r, 600)); // simulate network delay
      const issuerSignature = await mockIssuerWallet.signMessage(ethers.getBytes(messageHash));

      // 3. Submit proof on-chain
      setStatus('Publishing proof commitment to chain...');
      const contract = new ethers.Contract(
        addresses.contracts.ClaimVerifier,
        ClaimVerifierABI.abi,
        signer
      );

      const expiry = Math.floor(Date.now() / 1000) + (365 * 24 * 3600); // 1 year from now
      const tx = await contract.submitClaim(Number(claimType), proofHash, expiry, issuerSignature);
      
      setStatus('Waiting for block confirmation...');
      await tx.wait();

      setStatus('Claim Proof successfully stored!');
      setTimeout(() => setStatus(''), 3000);
    } catch (err) {
      console.error(err);
      setError(err.message || 'Proof submission failed');
    } finally {
      if(!error) setLoading(false);
    }
  };

  return (
    <div className="bg-gradient-to-br from-indigo-900/30 to-dark-800 rounded-3xl border border-indigo-500/20 p-8 relative overflow-hidden">
      <div className="absolute top-0 right-0 p-12 opacity-5 pointer-events-none">
        <Lock size={200} />
      </div>

      <div className="flex items-center gap-4 mb-8">
        <div className="p-3 bg-indigo-500/20 text-indigo-400 rounded-2xl">
          <FileBadge size={28} />
        </div>
        <div>
          <h2 className="text-2xl font-bold">Generate ZK Proof</h2>
          <p className="text-gray-400">Compute proof locally and store commitment on-chain.</p>
        </div>
      </div>

      <form onSubmit={generateAndSubmit} className="space-y-5 relative z-10">
        <div>
          <label className="text-sm font-medium text-gray-400 mb-2 block">Select Claim Type</label>
          <select
            value={claimType}
            onChange={e => setClaimType(Number(e.target.value))}
            className="w-full bg-dark-900 border border-gray-700 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-indigo-500/50 outline-none"
          >
            <option value={ClaimType.AGE_ABOVE_18}>Prove Age {'>'} 18</option>
            <option value={ClaimType.AGE_ABOVE_21}>Prove Age {'>'} 21</option>
          </select>
        </div>

        <div>
          <label className="text-sm font-medium text-gray-400 mb-2 block">Your Exact DOB (For local computation)</label>
          <input 
            type="date" required
            value={dob} onChange={e => setDob(e.target.value)}
            className="w-full bg-dark-900 border border-gray-700 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-indigo-500/50 outline-none transition-all placeholder:text-gray-600"
          />
        </div>

        <div>
          <label className="text-sm font-medium text-gray-400 mb-2 flex items-center gap-2">
            Local Identity Salt <span className="text-xs text-indigo-400 bg-indigo-500/10 px-2 py-0.5 rounded-full">Auto-filled</span>
          </label>
          <input 
            type="text" required readOnly={!!salt}
            value={salt} onChange={e => setSalt(e.target.value)}
            className="w-full bg-dark-900 border border-gray-700 rounded-xl px-4 py-3 text-gray-500 focus:ring-2 focus:ring-indigo-500/50 outline-none font-mono text-sm"
          />
        </div>

        {error && (
          <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-red-500 text-sm mt-4">
            {error}
          </div>
        )}

        {status && !error && (
            <div className="flex items-center gap-3 p-4 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-indigo-400 text-sm font-medium">
              {status.includes('successfully') ? <Check className="w-5 h-5"/> : <Loader2 className="w-5 h-5 animate-spin" />}
              {status}
            </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full flex items-center justify-between px-6 py-4 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white rounded-xl font-bold transition-all shadow-lg active:scale-[0.98]"
        >
          <span>{loading ? 'Processing...' : 'Generate & Submit Proof'}</span>
          <ArrowRight className="w-5 h-5" />
        </button>
      </form>
    </div>
  );
}
