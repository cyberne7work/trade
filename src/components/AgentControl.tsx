import { useState } from 'react';
import { useStore } from '../lib/store';

export const AgentControl = () => {
    const { isDelegated, logs, triggerTrade } = useStore();
    const [asset, setAsset] = useState("ETH-USD");
    const [amount, setAmount] = useState("0.1");
    const [side, setSide] = useState<'buy' | 'sell'>("buy");

    if (!isDelegated) {
        return (
            <div className="card" style={{ opacity: 0.5, pointerEvents: 'none' }}>
                <div className="card-header">Agent Control</div>
                <p>Waiting for delegation...</p>
            </div>
        );
    }

    return (
        <div className="card">
            <div className="card-header">
                <span>Agent Execution</span>
                <span className="status-badge status-active">Ready</span>
            </div>

            <div className="grid-2">
                <div>
                    <div className="input-group">
                        <label>Asset</label>
                        <select value={asset} onChange={e => setAsset(e.target.value)}>
                            <option value="ETH-USD">ETH-USD</option>
                            <option value="BTC-USD">BTC-USD</option>
                            <option value="SOL-USD">SOL-USD</option>
                        </select>
                    </div>

                    <div className="input-group">
                        <label>Amount</label>
                        <input 
                            type="number" 
                            step="0.01"
                            value={amount} 
                            onChange={e => setAmount(e.target.value)} 
                        />
                    </div>

                    <div className="input-group">
                        <label>Side</label>
                        <select value={side} onChange={e => setSide(e.target.value as 'buy' | 'sell')}>
                            <option value="buy">Buy</option>
                            <option value="sell">Sell</option>
                        </select>
                    </div>

                    <div className="grid-2">
                        <button className="btn-primary" style={{ background: side === 'buy' ? '#4CAF50' : '#888' }} onClick={() => triggerTrade({ asset, amount, side, leverage: 1 })}>
                            Trigger Buy
                        </button>
                        <button className="btn-primary" style={{ background: side === 'sell' ? '#F44336' : '#888' }} onClick={() => triggerTrade({ asset, amount, side, leverage: 1 })}>
                            Trigger Sell
                        </button>
                    </div>
                </div>

                <div>
                    <label>Agent Logs</label>
                    <div className="log-panel">
                        {logs.length === 0 && <span style={{ color: '#555' }}>No activity yet...</span>}
                        {logs.map((log, i) => (
                            <div key={i} className={`log-entry log-${log.type}`}>
                                <small style={{ color: '#666' }}>{new Date(log.timestamp).toLocaleTimeString()}</small><br/>
                                {log.message}
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};
