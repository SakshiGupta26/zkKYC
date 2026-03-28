import React, { useState } from 'react';
import { useWeb3 } from '../context/Web3Context';
import { generateIdentityHash } from '../utils/hashIdentity';
import { ethers } from 'ethers';
import addresses from '../contracts/addresses.json';
import IdentityRegistryABI from '../contracts/IdentityRegistry.json';
import { ShieldAlert, CheckCircle2, UserPlus, Loader2 } from 'lucide-react';

// Hardhat default account #0 private key used as our "mock issuer"
const MOCK_ISSUER_PKEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';

export default function RegisterIdentity() {
  const { provider, signer, account } = useWeb3();
  const [formData, setFormData] = useState({ name: '', dob: '', nationalId: '' });
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [localSalt, setLocalSalt] = useState('');

  const register = async (e) => {
    e.preventDefault();
    if (!signer || !account) {
      setError('Please connect your wallet first.');
      return;
    }
    setLoading(true);
    setError('');
    setStatus('Generating identity hash locally...');

    try {
      // 1. Generate identity hash in the browser
      const { commitment, salt } = generateIdentityHash(formData.name, formData.dob, formData.nationalId);
      setLocalSalt(salt);

      // Save salt to local storage for future reference
      localStorage.setItem(`zkkyc_salt_${account.toLowerCase()}`, salt);

      setStatus('Requesting issuer signature (Mock KYC)...');
      
      // 2. Mock KYC validation and signature (Normally happens on a backend)
      const mockIssuerWallet = new ethers.Wallet(MOCK_ISSUER_PKEY);
      const messageHash = ethers.keccak256(
        ethers.solidityPacked(
          ['bytes32', 'address'],
          [commitment, account]
        )
      );
      // Wait a moment purely for UX simulation
      await new Promise(r => setTimeout(r, 1000));
      const signature = await mockIssuerWallet.signMessage(ethers.getBytes(messageHash));

      setStatus('Submitting identity commitment to blockchain...');
      // 3. Submit to Blockchain
      const contract = new ethers.Contract(
        addresses.contracts.IdentityRegistry,
        IdentityRegistryABI.abi,
        signer
      );

      const tx = await contract.registerIdentity(commitment, signature);
      setStatus('Waiting for block confirmation...');
      await tx.wait();

      setSuccess(true);
      setStatus('Identity registered successfully!');
    } catch (err) {
      console.error(err);
      setError(err.reason || err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-dark-800/80 backdrop-blur-xl rounded-3xl border border-gray-800 p-8 shadow-2xl relative overflow-hidden">
      {/* Background glow */}
      <div className="absolute top-0 right-0 -m-20 w-64 h-64 bg-primary-500/10 rounded-full blur-3xl pointer-events-none"></div>

      <div className="flex items-center gap-4 mb-8">
        <div className="p-3 bg-primary-500/20 text-primary-500 rounded-2xl">
          <UserPlus size={28} />
        </div>
        <div>
          <h2 className="text-2xl font-bold">Register Identity</h2>
          <p className="text-gray-400">Your data never leaves this browser.</p>
        </div>
      </div>

      {success ? (
        <div className="text-center py-10 space-y-4">
          <div className="inline-flex items-center justify-center w-20 h-20 bg-green-500/20 text-green-500 rounded-full mb-4">
            <CheckCircle2 size={40} />
          </div>
          <h3 className="text-2xl font-bold">Successfully Registered</h3>
          <p className="text-gray-400 max-w-sm mx-auto">
            Your Soulbound Identity Token has been minted. Your PII hash is secured on-chain.
          </p>
          <div className="bg-dark-900 border border-gray-800 rounded-xl p-4 text-left mt-6 max-w-md mx-auto">
            <p className="text-xs text-primary-400 font-mono mb-1">YOUR SECRET SALT (SAVED LOCALLY)</p>
            <p className="text-sm font-mono text-gray-300 break-all">{localSalt}</p>
            <p className="text-xs text-gray-500 mt-2">
              Warning: If you clear your browser data, you will need this salt to generate zero-knowledge proofs.
            </p>
          </div>
        </div>
      ) : (
        <form onSubmit={register} className="space-y-5 relative z-10">
          <div>
            <label className="block text-sm text-gray-400 font-medium mb-2">Legal Name</label>
            <input 
              type="text" required
              value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})}
              className="w-full bg-dark-900 border border-gray-700 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-primary-500/50 outline-none transition-all placeholder:text-gray-600"
              placeholder="e.g. Alice Johnson"
            />
          </div>
          <div>
            <label className="block text-sm text-gray-400 font-medium mb-2">Date of Birth (YYYY-MM-DD)</label>
            <input 
              type="date" required
              value={formData.dob} onChange={e => setFormData({...formData, dob: e.target.value})}
              className="w-full bg-dark-900 border border-gray-700 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-primary-500/50 outline-none transition-all"
            />
          </div>
          <div>
            <label className="block text-sm text-gray-400 font-medium mb-2">National ID / SSN</label>
            <input 
              type="password" required
              value={formData.nationalId} onChange={e => setFormData({...formData, nationalId: e.target.value})}
              className="w-full bg-dark-900 border border-gray-700 rounded-xl px-4 py-3 text-white focus:ring-2 focus:ring-primary-500/50 outline-none transition-all placeholder:text-gray-600"
              placeholder="Enter ID number"
            />
          </div>

          {error && (
            <div className="flex items-start gap-3 p-4 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">
              <ShieldAlert className="shrink-0 w-5 h-5" />
              <span>{error}</span>
            </div>
          )}
          
          {status && !error && (
             <div className="flex items-center gap-3 p-4 bg-primary-500/10 border border-primary-500/20 rounded-xl text-primary-400 text-sm font-medium">
               {loading && <Loader2 className="w-4 h-4 animate-spin" />}
               {status}
             </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-4 flex items-center justify-center py-4 bg-primary-500 hover:bg-primary-400 disabled:opacity-50 text-white rounded-xl font-bold text-lg shadow-[0_0_20px_rgba(59,130,246,0.2)] transition-all active:scale-[0.98]"
          >
            {loading ? 'Processing...' : 'Register Identity Securely'}
          </button>
        </form>
      )}
    </div>
  );
}
