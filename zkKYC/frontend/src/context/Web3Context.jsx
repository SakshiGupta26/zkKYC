import React, { createContext, useContext, useState, useEffect } from 'react';
import { ethers } from 'ethers';

const Web3Context = createContext();

// Mock provider used entirely for visual demo purposes when MetaMask is absolutely missing.
class DemoProvider {
  constructor() {}
  async send() {}
  async getSigner() { return new DemoSigner(); }
}
class DemoSigner {
  async getAddress() { return "0xDemoUser...5678"; }
  async signMessage() { return "0xmocksignature"; }
}

export function Web3Provider({ children }) {
  const [provider, setProvider] = useState(null);
  const [signer, setSigner] = useState(null);
  const [account, setAccount] = useState(null);
  const [error, setError] = useState(null);
  const [isDemoMode, setIsDemoMode] = useState(false);

  // Expose an explicit "connectWallet" to the UI
  const connectWallet = async () => {
    if (window.ethereum) {
      try {
        const _provider = new ethers.BrowserProvider(window.ethereum);
        await _provider.send("eth_requestAccounts", []);
        const _signer = await _provider.getSigner();
        const _account = await _signer.getAddress();
        
        setProvider(_provider);
        setSigner(_signer);
        setAccount(_account);
        setError(null);
        setIsDemoMode(false);
      } catch (err) {
        setError(err.message);
      }
    } else {
      // Return a special error code so App.jsx can display the attractive "Demo Switch" modal
      setError("NO_WALLET");
    }
  };

  // Called if they accept Demo Mode
  const startDemoMode = async () => {
    setProvider(new DemoProvider());
    const demoSigner = new DemoSigner();
    setSigner(demoSigner);
    setAccount(await demoSigner.getAddress());
    setIsDemoMode(true);
    setError(null);
  };

  const disconnectWallet = () => {
    setProvider(null);
    setSigner(null);
    setAccount(null);
    setIsDemoMode(false);
    setError(null);
  };

  useEffect(() => {
    if (window.ethereum) {
      window.ethereum.on('accountsChanged', (accounts) => {
        if (accounts.length > 0) {
          connectWallet();
        } else {
          disconnectWallet();
        }
      });
      window.ethereum.on('chainChanged', () => {
        window.location.reload();
      });
    }
  }, []);

  return (
    <Web3Context.Provider value={{ 
      provider, signer, account, connectWallet, disconnectWallet, 
      error, setError, isDemoMode, startDemoMode 
    }}>
      {children}
    </Web3Context.Provider>
  );
}

export function useWeb3() {
  return useContext(Web3Context);
}
