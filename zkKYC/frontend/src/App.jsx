import React, { useState } from 'react';
import { useWeb3 } from './context/Web3Context';
import { Wallet, ShieldCheck, UserCircle, Settings, FileBadge, CheckSquare, Search, Sparkles, LogOut, Download } from 'lucide-react';
import RegisterIdentity from './components/RegisterIdentity';
import IdentityDashboard from './components/IdentityDashboard';
import ProofGenerator from './components/ProofGenerator';
import VerifyAccess from './components/VerifyAccess';

function App() {
  const { account, connectWallet, disconnectWallet, error, setError, isDemoMode, startDemoMode } = useWeb3();
  const [activeTab, setActiveTab] = useState('dashboard');

  const renderContent = () => {
    switch(activeTab) {
      case 'dashboard': return <IdentityDashboard />;
      case 'register': return <RegisterIdentity />;
      case 'proof': return <ProofGenerator />;
      case 'verify': return <VerifyAccess />;
      default: return <IdentityDashboard />;
    }
  };

  return (
    <div className="min-h-screen bg-dark-950 text-gray-100 selection:bg-primary-500/30 overflow-x-hidden relative font-sans">
      
      {/* Dynamic Background Effects */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-primary-600/20 rounded-full mix-blend-screen filter blur-[120px] animate-blob"></div>
        <div className="absolute top-[20%] right-[-10%] w-[30%] h-[30%] bg-purple-600/20 rounded-full mix-blend-screen filter blur-[100px] animate-blob" style={{ animationDelay: '2s' }}></div>
        <div className="absolute bottom-[-20%] left-[20%] w-[50%] h-[50%] bg-blue-600/10 rounded-full mix-blend-screen filter blur-[150px] animate-blob" style={{ animationDelay: '4s' }}></div>
      </div>

      {/* Header */}
      <nav className="sticky top-0 z-50 backdrop-blur-xl bg-dark-950/70 border-b border-gray-800/50 shadow-[0_4px_30px_rgba(0,0,0,0.1)] transition-all">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-20">
            <div className="flex items-center gap-3 cursor-pointer group hover:scale-[1.02] transition-transform">
              <div className="relative">
                <div className="absolute inset-0 bg-primary-500 rounded-full blur-md opacity-50 group-hover:opacity-80 transition-opacity"></div>
                <ShieldCheck className="h-10 w-10 text-primary-400 relative z-10 animate-pulse-glow" strokeWidth={1.5} />
              </div>
              <span className="text-2xl font-extrabold tracking-tight text-white drop-shadow-md">
                zk<span className="text-transparent bg-clip-text bg-gradient-to-r from-primary-400 to-blue-600">KYC</span>
              </span>
            </div>
            
            <div className="flex items-center gap-4">
              {account ? (
                <div className="flex items-center gap-4 animate-fade-in-up">
                  {isDemoMode && (
                     <span className="hidden sm:inline-flex px-3 py-1 bg-yellow-500/10 border border-yellow-500/30 text-yellow-500 text-xs font-bold rounded-full uppercase tracking-wider">
                       Demo Mode
                     </span>
                  )}
                  <div className="px-5 py-2.5 rounded-full bg-dark-800/80 border border-gray-700/50 text-sm font-semibold text-gray-200 flex items-center gap-3 backdrop-blur-md shadow-inner hover:bg-dark-700 transition-colors">
                    <span className="w-2.5 h-2.5 rounded-full bg-green-500 shadow-[0_0_10px_#22c55e] animate-pulse"></span>
                    {account.slice(0, 5)}...{account.slice(-4)}
                  </div>
                  <button
                    onClick={disconnectWallet}
                    className="p-2.5 rounded-full bg-dark-800/50 border border-gray-800 hover:bg-red-500/10 hover:border-red-500/30 hover:text-red-400 text-gray-400 transition-all"
                    title="Disconnect"
                  >
                    <LogOut className="w-5 h-5" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={connectWallet}
                  className="group relative flex items-center gap-2 px-8 py-3 rounded-full bg-white text-gray-900 font-bold overflow-hidden transition-all hover:scale-105 active:scale-95 shadow-[0_0_20px_rgba(255,255,255,0.15)] hover:shadow-[0_0_30px_rgba(255,255,255,0.3)] animate-fade-in"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-gray-100 to-white opacity-0 group-hover:opacity-100 transition-opacity"></div>
                  <Wallet className="w-5 h-5 relative z-10" />
                  <span className="relative z-10">Connect Wallet</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 relative z-10">
        
        {/* Modal for No Wallet */}
        {error === 'NO_WALLET' && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-dark-950/80 backdrop-blur-sm p-4 animate-fade-in">
            <div className="bg-dark-900 border border-gray-800 rounded-3xl p-8 max-w-md w-full shadow-2xl relative overflow-hidden text-center animate-fade-in-up">
              <div className="absolute top-0 right-0 w-64 h-64 bg-primary-500/5 rounded-full blur-3xl pointer-events-none"></div>
              
              <div className="w-20 h-20 bg-dark-800 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner border border-gray-800">
                <Wallet className="w-10 h-10 text-gray-400" />
              </div>
              <h3 className="text-2xl font-bold mb-3 text-white">Wallet Required</h3>
              <p className="text-gray-400 text-sm mb-8 leading-relaxed">
                To interact with zkKYC on the blockchain, you need a Web3 wallet like MetaMask extension installed in your browser.
              </p>
              
              <div className="space-y-4">
                <a href="https://metamask.io/download/" target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 w-full py-3.5 bg-primary-600 hover:bg-primary-500 text-white font-bold rounded-xl transition-all">
                  <Download className="w-5 h-5" /> Install MetaMask
                </a>
                <button onClick={() => {setError(null); startDemoMode();}} className="flex items-center justify-center gap-2 w-full py-3.5 bg-dark-800 hover:bg-dark-700 text-gray-300 font-semibold rounded-xl border border-gray-700 transition-all">
                  <Sparkles className="w-5 h-5 text-yellow-500" /> Continue in Demo Mode
                </button>
                <button onClick={() => setError(null)} className="text-sm text-gray-500 hover:text-white mt-4 inline-block">
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Normal Error State */}
        {error && error !== 'NO_WALLET' && (
          <div className="mb-10 p-5 bg-red-500/10 border border-red-500/20 rounded-2xl text-red-400 text-sm flex items-center gap-3 flex-wrap max-w-3xl mx-auto shadow-lg backdrop-blur-md animate-fade-in">
            <div className="p-2 bg-red-400/20 rounded-full"><ShieldCheck className="w-5 h-5" /></div>
            <span className="font-semibold text-base">Error:</span> {error}
          </div>
        )}

        {account ? (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
            
            {/* Sidebar Navigation */}
            <div className="lg:col-span-1 space-y-3 animate-fade-in-up">
               <div className="p-1.5 bg-dark-900/50 backdrop-blur-sm border border-gray-800/60 rounded-3xl space-y-1">
                 <button onClick={() => setActiveTab('dashboard')} className={`w-full flex items-center gap-3.5 px-5 py-4 rounded-[1.25rem] transition-all font-semibold ${activeTab === 'dashboard' ? 'bg-primary-600 text-white shadow-lg shadow-primary-500/20' : 'hover:bg-dark-800 text-gray-400 hover:text-white'}`}>
                   <UserCircle className="w-5 h-5" /> My Identity
                 </button>
                 <button onClick={() => setActiveTab('register')} className={`w-full flex items-center gap-3.5 px-5 py-4 rounded-[1.25rem] transition-all font-semibold ${activeTab === 'register' ? 'bg-primary-600 text-white shadow-lg shadow-primary-500/20' : 'hover:bg-dark-800 text-gray-400 hover:text-white'}`}>
                   <CheckSquare className="w-5 h-5" /> Register Identity
                 </button>
                 <button onClick={() => setActiveTab('proof')} className={`w-full flex items-center gap-3.5 px-5 py-4 rounded-[1.25rem] transition-all font-semibold ${activeTab === 'proof' ? 'bg-primary-600 text-white shadow-lg shadow-primary-500/20' : 'hover:bg-dark-800 text-gray-400 hover:text-white'}`}>
                   <FileBadge className="w-5 h-5" /> Generate Proof
                 </button>
               </div>
               
               <div className="pt-2">
                  <p className="text-xs uppercase tracking-wider text-gray-500 font-bold mb-3 px-4">dApp Interoperability</p>
                  <div className="p-1.5 bg-dark-900/50 backdrop-blur-sm border border-gray-800/60 rounded-3xl">
                    <button onClick={() => setActiveTab('verify')} className={`w-full flex items-center gap-3.5 px-5 py-4 rounded-[1.25rem] transition-all font-semibold ${activeTab === 'verify' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20' : 'hover:bg-dark-800 text-gray-400 hover:text-white'}`}>
                      <Search className="w-5 h-5" /> Verify Access
                    </button>
                  </div>
               </div>
            </div>

            {/* View Container */}
            <div className="lg:col-span-3">
              <div className="transition-all duration-500 ease-out animate-fade-in-up bg-dark-900/40 backdrop-blur-sm border border-gray-800/50 rounded-[2rem] p-4 sm:p-2 shadow-2xl">
                {renderContent()}
              </div>
            </div>

          </div>
        ) : (
          <div className="flex flex-col items-center justify-center min-h-[70vh] text-center max-w-4xl mx-auto px-4 z-10">
            <div className="relative mb-12 group animate-float">
              {/* Massive ambient glow behind logo */}
              <div className="absolute inset-0 bg-primary-500 blur-[80px] opacity-20 group-hover:opacity-40 transition-opacity duration-1000 rounded-full aspect-square"></div>
              
              <div className="w-32 h-32 bg-dark-900/80 backdrop-blur-md rounded-[2.5rem] flex items-center justify-center shadow-2xl border border-gray-800 relative z-10 transform -rotate-6 group-hover:rotate-0 transition-all duration-500">
                <ShieldCheck className="w-16 h-16 text-primary-400" />
              </div>
              
              {/* Floating decorative elements */}
              <div className="absolute -right-8 -top-8 w-16 h-16 bg-blue-500/10 border border-blue-500/20 backdrop-blur-md rounded-2xl -rotate-12 animate-pulse-glow flex items-center justify-center">
                <FileBadge className="w-6 h-6 text-blue-400" />
              </div>
              <div className="absolute -left-6 -bottom-6 w-12 h-12 bg-purple-500/10 border border-purple-500/20 backdrop-blur-md rounded-xl rotate-12 flex items-center justify-center">
                 <CheckSquare className="w-5 h-5 text-purple-400" />
              </div>
            </div>

            <h1 className="text-5xl sm:text-7xl font-extrabold mb-8 tracking-tight leading-[1.1] animate-fade-in-up">
              Own your identity, <br className="hidden sm:block" />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary-400 via-blue-400 to-indigo-500 animate-gradient-x">
                protect your privacy.
              </span>
            </h1>
            
            <p className="text-lg sm:text-2xl text-gray-400 mb-14 leading-relaxed max-w-2xl font-medium animate-fade-in-up" style={{ animationDelay: '0.1s' }}>
              Register once. Form zero-knowledge commitments. Prove your credentials to any Web3 protocol without revealing raw personal data.
            </p>
            
            <div className="flex flex-col sm:flex-row items-center justify-center gap-6 animate-fade-in-up w-full sm:w-auto" style={{ animationDelay: '0.2s' }}>
              <button
                onClick={connectWallet}
                className="group relative flex items-center justify-center gap-3 px-10 py-5 w-full sm:w-auto rounded-full bg-white text-gray-900 font-bold text-lg overflow-hidden transition-all hover:scale-105 active:scale-95 shadow-[0_0_40px_rgba(255,255,255,0.15)] hover:shadow-[0_0_60px_rgba(255,255,255,0.25)]"
              >
                <div className="absolute inset-0 bg-gradient-to-r from-gray-100 to-white opacity-0 group-hover:opacity-100 transition-opacity"></div>
                <Wallet className="w-6 h-6 relative z-10" />
                <span className="relative z-10">Connect Web3 Wallet</span>
              </button>
              
              <button 
                onClick={() => {setError(null); startDemoMode();}}
                className="flex items-center justify-center gap-3 px-10 py-5 w-full sm:w-auto rounded-full bg-dark-800/80 hover:bg-dark-700 backdrop-blur-md text-white font-bold text-lg border border-gray-700 transition-all hover:scale-105 active:scale-95 group"
              >
                <Sparkles className="w-5 h-5 text-yellow-500 group-hover:animate-pulse" />
                Try Interactive Demo
              </button>
            </div>
            
            {/* Trusted by strip */}
            <div className="mt-24 pt-10 border-t border-gray-800/50 w-full animate-fade-in-up" style={{ animationDelay: '0.4s' }}>
              <p className="text-sm font-bold tracking-widest text-gray-500 uppercase mb-8">Secured by Cryptographic Commitments</p>
              <div className="flex justify-center flex-wrap gap-12 opacity-40 grayscale mix-blend-screen pointer-events-none">
                {/* Mock logos text */}
                <h3 className="text-2xl font-bold font-serif italic tracking-tighter">Ethereum</h3>
                <h3 className="text-2xl font-black tracking-widest">POLYGON</h3>
                <h3 className="text-2xl font-extrabold font-mono">ARBITRUM</h3>
              </div>
            </div>

          </div>
        )}
      </main>
    </div>
  );
}

export default App;
