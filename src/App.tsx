import './App.css'
import { DelegationPanel } from './components/DelegationPanel'
import { AgentControl } from './components/AgentControl'

function App() {
  return (
    <div className="container">
      <header style={{ marginBottom: '2rem', textAlign: 'center' }}>
        <h1 style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>Delegated Signing Agent</h1>
        <p style={{ color: '#888' }}>
          Connect MetaMask {'->'} Delegate Authority {'->'} Agent Executes Trades
        </p>
      </header>

      <main>
        <DelegationPanel />
        <AgentControl />
      </main>

      <footer style={{ marginTop: '2rem', borderTop: '1px solid #333', paddingTop: '1rem', color: '#555', textAlign: 'center', fontSize: '0.8rem' }}>
        <p>
          <strong>Security Note:</strong> This agent is non-custodial. It only signs orders within your specified limits.
          <br/>
          Keys are ephemeral and stored only in session memory.
        </p>
      </footer>
    </div>
  )
}

export default App
