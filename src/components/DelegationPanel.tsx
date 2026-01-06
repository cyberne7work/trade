import { useState } from 'react';
import { useStore } from '../lib/store';

export const DelegationPanel = () => {
    const { 
        userAddress, 
        isDelegated, 
        delegation, 
        connectWallet, 
        disconnectWallet,
        revokeDelegation,
        createDelegation, 
        apiKey,
        vaultId,
        loginToExchange
    } = useStore();

    const [maxSize, setMaxSize] = useState("1.0");
    const [maxLev, setMaxLev] = useState(5);
    const [expiry, setExpiry] = useState(60); // minutes

    // 1. Wallet Connection & Exchange Login Section
    const renderWalletSection = () => {
        if (!userAddress) {
            return (
                <div className="card mb-4">
                    <div className="card-header text-cyber-blue">1. Wallet Connection</div>
                    <button 
                        onClick={connectWallet}
                        className="w-full bg-cyber-blue/20 hover:bg-cyber-blue/30 text-cyber-blue border border-cyber-blue/50 p-3 rounded transition-all font-mono"
                    >
                        Connect MetaMask
                    </button>
                </div>
            );
        }

        return (
            <div className="card mb-4 space-y-2">
                 <div className="flex justify-between items-center">
                    <div className="text-sm text-slate-400">Connected: <span className="text-white font-mono">{userAddress.slice(0,6)}...{userAddress.slice(-4)}</span></div>
                    <button onClick={() => disconnectWallet()} className="text-xs text-red-400 underline">Disconnect</button>
                 </div>

                 {!apiKey ? (
                    <button
                        onClick={loginToExchange}
                        className="w-full bg-yellow-600/20 hover:bg-yellow-600/30 text-yellow-500 border border-yellow-500/50 p-2 rounded transition-all font-mono text-sm"
                    >
                        LOGIN TO EXCHANGE (Sign L1)
                    </button>
                ) : (
                     <div className="text-xs text-green-500 font-mono bg-green-900/20 p-2 rounded border border-green-900/50 text-center">
                        ✓ Exchange Logged In (Vault: {vaultId})
                     </div>
                )}
            </div>
        );
    };

    if (!userAddress) return renderWalletSection();

    if (isDelegated && delegation) {
        return (
            <div>
                {renderWalletSection()}
                <div className="card">
                    <div className="card-header">
                        <span>Delegation Active</span>
                        <span className="status-badge status-active">Authorized</span>
                    </div>
                    <div style={{ marginBottom: '1rem', color: '#ccc' }}>
                        <p><strong>Agent Key:</strong> {delegation.delegatedKey.slice(0,6)}...</p>
                        <pre style={{ background: '#111', padding: '0.5rem', fontSize: '0.75em', overflow: 'auto' }}>
                            {delegation.message}
                        </pre>
                    </div>
                    <button className="btn-danger" onClick={revokeDelegation}>
                        Revoke Authority
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div>
            {renderWalletSection()}
            <div className="card">
                <div className="card-header">
                    <span>Delegate Authority</span>
                </div>
            
            <p style={{ color: '#aaa', marginBottom: '1rem' }}>
                Authorize the agent to sign trades on your behalf within these limits:
            </p>

            <div className="input-group">
                <label>Max Order Size (ETH)</label>
                <input 
                    type="number" 
                    value={maxSize} 
                    onChange={e => setMaxSize(e.target.value)} 
                />
            </div>

            <div className="input-group">
                <label>Max Leverage (x)</label>
                <input 
                    type="number" 
                    value={maxLev} 
                    onChange={e => setMaxLev(parseInt(e.target.value))} 
                />
            </div>

            <div className="input-group">
                <label>Session Expiry (Minutes)</label>
                <input 
                    type="number" 
                    value={expiry} 
                    onChange={e => setExpiry(parseInt(e.target.value))} 
                />
            </div>

            <button className="btn-primary" onClick={() => createDelegation({ maxSize, maxLeverage: maxLev, expiry })}>
                Sign Delegation Message
            </button>
            </div>
        </div>
    );
};
