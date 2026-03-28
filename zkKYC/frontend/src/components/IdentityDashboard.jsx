import React, { useState, useEffect } from 'react';
import { useWeb3 } from '../context/Web3Context';
import { ethers } from 'ethers';
import addresses from '../contracts/addresses.json';
import IdentityRegistryABI from '../contracts/IdentityRegistry.json';
import ClaimVerifierABI from '../contracts/ClaimVerifier.json';
import { UserCircle, Hexagon, Shield, Activity, Clock } from 'lucide-react';

export default function IdentityDashboard() {
  const { provider, account } = useWeb3();
  const [record, setRecord] = useState(null);
  const [claimsCount, setClaimsCount] = useState(0);
  const [reputation, setReputation] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchStatus = async () => {
      if (!provider || !account) return;
      try {
        const idContract = new ethers.Contract(
          addresses.contracts.IdentityRegistry,
          IdentityRegistryABI.abi,
          provider
        );
        const cvContract = new ethers.Contract(
          addresses.contracts.ClaimVerifier,
          ClaimVerifierABI.abi,
          provider
        );

        const rec = await idContract.getIdentityRecord(account);
        if (rec.isVerified) {
          setRecord(rec);
          const sbt = await idContract.getSbtTokenId(account);
          const cnt = await cvContract.getClaimCount(account);
          const rep = await cvContract.getReputationScore(account);

          setRecord({ ...rec, sbtTokenId: sbt.toString() });
          setClaimsCount(Number(cnt));
          setReputation(Number(rep));
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchStatus();
  }, [provider, account]);

  if (loading) {
    return <div className="p-8 animate-pulse text-gray-400">Loading identity status...</div>;
  }

  if (!record || !record.isVerified) {
    return (
      <div className="p-8 bg-dark-800/80 rounded-3xl border border-gray-800 text-center">
        <Shield className="w-16 h-16 text-gray-600 mx-auto mb-4" />
        <h3 className="text-xl font-bold mb-2">No Active Identity</h3>
        <p className="text-gray-400">You haven't registered your identity on this wallet yet.</p>
      </div>
    );
  }

  return (
    <div className="bg-dark-800/80 rounded-3xl border border-gray-800 shadow-xl overflow-hidden">
      <div className="border-b border-gray-800 bg-dark-900/50 p-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <UserCircle className="w-8 h-8 text-green-400" />
          <h2 className="text-2xl font-bold">Verified Identity</h2>
        </div>
        <div className="px-3 py-1 bg-green-500/10 text-green-400 text-sm font-semibold rounded-full border border-green-500/20 flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div> Active
        </div>
      </div>

      <div className="p-6 md:p-8 grid grid-cols-1 md:grid-cols-2 gap-8">
        
        <div className="space-y-6">
          <div>
            <p className="text-sm text-gray-500 mb-1 flex items-center gap-2"><Hexagon size={16}/> Identity Hash</p>
            <p className="font-mono text-xs sm:text-sm text-gray-300 bg-dark-900 p-3 rounded-xl border border-gray-800 break-all">
              {record.identityHash}
            </p>
          </div>
          <div>
            <p className="text-sm text-gray-500 mb-1 flex items-center gap-2"><Clock size={16}/> Registered Since</p>
            <p className="text-lg font-medium">
              {new Date(Number(record.registeredAt) * 1000).toLocaleDateString(undefined, {
                 year: 'numeric', month: 'long', day: 'numeric' 
              })}
            </p>
          </div>
          <div>
            <p className="text-sm text-gray-500 mb-1">Issuer Authority</p>
            <p className="font-mono text-sm text-gray-300">{record.issuedBy}</p>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className="bg-gradient-to-br from-primary-900/40 to-dark-900 border border-primary-500/20 p-6 rounded-2xl relative overflow-hidden">
             <div className="absolute -right-6 -bottom-6 opacity-10">
               <Shield size={120} />
             </div>
             <p className="text-sm text-primary-400 font-semibold mb-1">SBT Token ID</p>
             <p className="text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-primary-300 to-primary-500">
               #{record.sbtTokenId}
             </p>
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-dark-900 border border-gray-800 p-5 rounded-2xl flex flex-col justify-center">
              <p className="text-sm text-gray-500 font-medium mb-1">Active Claims</p>
              <div className="flex items-center gap-3">
                <Activity className="text-blue-400 w-5 h-5" />
                <span className="text-2xl font-bold">{claimsCount}</span>
              </div>
            </div>
            <div className="bg-dark-900 border border-gray-800 p-5 rounded-2xl flex flex-col justify-center">
              <p className="text-sm text-gray-500 font-medium mb-1">Reputation</p>
              <div className="flex items-center gap-3">
                <Shield className="text-purple-400 w-5 h-5" />
                <span className="text-2xl font-bold">{reputation} PTS</span>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
