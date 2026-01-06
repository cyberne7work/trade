import { create } from 'zustand';
import { ethers } from 'ethers';
import { Agent } from './agent';
import { ExtendedApi } from './extendedApi';
import { DelegationStorage } from './storage';
import type { DelegationSignature, OrderPayload } from './types';
import { signOrder, getStarkPublicKey } from './snip12_signing';

interface LogEntry {
  timestamp: number;
  message: string;
  type: 'info' | 'success' | 'error';
}

interface AppState {
  agent: Agent;
  provider: ethers.BrowserProvider | null;
  signer: ethers.JsonRpcSigner | null;
  userAddress: string | null;
  apiKey: string | null;
  accountId: string | null;
  vaultId: string | null;
  starkPrivateKey: string | null;
  logs: LogEntry[];
  
  isDelegated: boolean;
  delegation: DelegationSignature | null;

  connectWallet: () => Promise<void>;
  disconnectWallet: () => void;
  addLog: (message: string, type?: 'info' | 'success' | 'error') => void;
  
  // Actions
  refreshDelegationStatus: () => void;
  createDelegation: (scope: any) => Promise<void>;
  revokeDelegation: () => void;
  loginToExchange: () => Promise<void>;
  triggerTrade: (payload: OrderPayload) => Promise<void>;
}

export const useStore = create<AppState>((set, get) => {
  const agent = new Agent();
  const storedCreds = DelegationStorage.getApiCredentials();

  return {
    agent,
    provider: null,
    signer: null,
    userAddress: null,
    apiKey: storedCreds?.apiKey || null,
    accountId: null, // Will be fetched during login
    vaultId: storedCreds?.vaultId || null,
    starkPrivateKey: null, // Will be fetched during login
    logs: [],
    isDelegated: !!agent.getDelegationStatus(),
    delegation: agent.getDelegationStatus(),

    addLog: (message, type = 'info') => {
      set((state) => ({
        logs: [{ timestamp: Date.now(), message, type }, ...state.logs]
      }));
    },

    connectWallet: async () => {
      if (!window.ethereum) {
        get().addLog("MetaMask not found", 'error');
        return;
      }
      try {
        const provider = new ethers.BrowserProvider(window.ethereum);
        const signer = await provider.getSigner();
        const address = await signer.getAddress();
        
        // Load stored credentials if they exist
        const storedCreds = DelegationStorage.getApiCredentials();
        
        set({ 
          provider, 
          signer, 
          userAddress: address,
          apiKey: storedCreds?.apiKey || null,
          accountId: null, // Will be refetched on next login
          vaultId: storedCreds?.vaultId || null
        });
        
        get().addLog(`Connected: ${address}`, 'success');
        if (storedCreds?.apiKey) {
          get().addLog(`Restored login session (Vault: ${storedCreds.vaultId})`, 'info');
        }
      } catch (e: any) {
        get().addLog(`Connection failed: ${e.message}`, 'error');
      }
    },

    disconnectWallet: () => {
      DelegationStorage.clearAll();
      set({ provider: null, signer: null, userAddress: null, apiKey: null, accountId: null, vaultId: null, starkPrivateKey: null });
      get().addLog("Disconnected wallet & Cleared Session");
    },

    refreshDelegationStatus: () => {
      const d = agent.getDelegationStatus();
      set({ isDelegated: !!d, delegation: d });
    },

    createDelegation: async (scopeInput: any) => {
      const { signer, agent, addLog, refreshDelegationStatus } = get();
      if (!signer) {
        addLog("Wallet not connected", 'error');
        return;
      }

      try {
        const expiry = Date.now() + (scopeInput.expiry || 60) * 60 * 1000;
        const scope = {
          maxSize: scopeInput.maxSize,
          maxLeverage: scopeInput.maxLeverage,
          allowedMarkets: ["ETH-USD", "BTC-USD"],
          expiry
        };
        const nonce = Math.floor(Math.random() * 1000000); // Random nonce

        const message = agent.createDelegationMessage(scope, nonce);
        
        addLog("Requesting user signature...", 'info');
        const signature = await signer.signMessage(message);
        
        const delegation: DelegationSignature = {
          signer: await signer.getAddress(),
          signature,
          message,
          delegatedKey: agent.getEphemeralPublicKey()
        };

        agent.setDelegation(delegation);
        refreshDelegationStatus();
        addLog("Delegation Signed & Active", 'success');
      } catch (e: any) {
        addLog(`Signing failed: ${e.message}`, 'error');
      }
    },

    revokeDelegation: () => {
      get().agent.clearDelegation();
      get().refreshDelegationStatus();
      get().addLog("Delegation Revoked", 'info');
    },

    loginToExchange: async () => {
      const { signer, addLog } = get();
      if (!signer) {
          addLog("Wallet not connected", "error");
          return;
      }
      
      try {
        addLog("Signing L1 Login message (Step 1/2)...", "info");
        
        const res = await ExtendedApi.completeLogin(signer);
        
        if (res.error) {
            addLog(`Login Failed: ${res.error}`, "error");
        } else {
            set({ apiKey: res.apiKey, accountId: res.accountId, vaultId: res.vaultId, starkPrivateKey: res.starkPrivateKey });
            if(res.apiKey && res.vaultId) {
               DelegationStorage.saveApiCredentials(res.apiKey, res.vaultId);
            }
            if (res.starkPrivateKey) {
                addLog("Logged in with Stark key!", "success");
            } else {
                addLog("Logged in (using ephemeral Stark key)", "success");
            }
        }
      } catch (e: any) {
         addLog(`Login Error: ${e.message}`, "error");
      }
    },

    triggerTrade: async (payload: OrderPayload) => {
      const { agent, addLog, apiKey, accountId, vaultId, starkPrivateKey } = get();
      
      if (!apiKey || !accountId || !vaultId) {
          addLog("Not logged in. Please Login first.", "error");
          return;
      }
      
      if (!starkPrivateKey) {
          addLog("Stark key not available. Please re-login.", "error");
          return;
      }
      
      try {
          addLog("Fetching market configuration...", 'info');
          
          // 1. Get market info
          const marketInfo = await ExtendedApi.getMarketInfo(payload.asset);
          
          if (!marketInfo) {
            addLog(`Failed to fetch market info for ${payload.asset}`, 'error');
            return;
          }
          
          // 2. Stark domain for Extended Sepolia (from their official SDK)
          const starknetDomain = {
            name: 'Perpetuals',
            version: 'v0',
            chainId: 'SN_SEPOLIA',
            revision: '1'
          };
          
          addLog("Preparing order...", 'info');
          
          // 3. Calculate amounts in Stark format using BigInt to avoid float precision loss
          const priceStr = payload.price || marketInfo.marketStats?.lastPrice || '2000';
          const amountStr = payload.amount;
          
          // Log full l2Config to find trade/quantization resolution fields
          console.log('Full l2Config from Extended:', marketInfo.l2Config);
          
          // Get actual trade resolutions from market config
          // Extended may use different field names: tradeResolution, quantization, quantum, etc.
          const settlementResolutionCollateral = BigInt(marketInfo.l2Config.collateralResolution || marketInfo.l2Config.collateralQuantum || 1000000);
          const settlementResolutionSynthetic = BigInt(marketInfo.l2Config.syntheticResolution || marketInfo.l2Config.syntheticQuantum || 1000000000000000000);
          
          console.log('Market resolutions from Extended:', {
            market: payload.asset,
            collateralResolution: settlementResolutionCollateral.toString(),
            syntheticResolution: settlementResolutionSynthetic.toString(),
            amount: amountStr,
            price: priceStr
          });
          
          // Helper to scale decimal string to BigInt with resolution
          const scaleDecimal = (valueStr: string, resolution: bigint): bigint => {
            const [intPart, fracPart = ''] = valueStr.split('.');
            // Pad fractional part to 18 decimals for precision
            const fracPadded = fracPart.padEnd(18, '0');
            // Scale: intPart * resolution + (fracPart * resolution / 10^18)
            return BigInt(intPart) * resolution + 
                   (BigInt(fracPadded.slice(0, 18)) * resolution) / (10n ** 18n);
          };
          
          // Scale synthetic amount (quantity)
          const syntheticAmountStark = scaleDecimal(amountStr, settlementResolutionSynthetic).toString();
          
          // Scale collateral amount (quantity * price)
          const price = parseFloat(priceStr);
          const amount = parseFloat(amountStr);
          const collateralValue = (amount * price).toFixed(6); // Use fixed precision
          const collateralAmountStark = scaleDecimal(collateralValue, settlementResolutionCollateral).toString();
          
          console.log('Scaled amounts (BigInt):', {
            syntheticAmountStark,
            collateralAmountStark
          });
          
          // Fee calculation (taker fee is typically 0.025% = 0.00025)
          const feeRate = 0.00025;
          const collateralValueNum = parseFloat(collateralValue);
          const feeStark = scaleDecimal((collateralValueNum * feeRate).toFixed(6), settlementResolutionCollateral).toString();
          
          // Asset IDs from market config
          const assetIdCollateral = marketInfo.l2Config.collateralId;
          const assetIdSynthetic = marketInfo.l2Config.syntheticId;
          
          // Use monotonic nonce per vault (required by Extended for StarkEx order sequencing)
          const nonceKey = `extended_nonce_${vaultId}`;
          const lastNonce = BigInt(localStorage.getItem(nonceKey) || '0');
          const newNonce = lastNonce + 1n;
          localStorage.setItem(nonceKey, newNonce.toString());
          const nonce = newNonce.toString();
          
          console.log('Nonce management:', {
            vaultId,
            lastNonce: lastNonce.toString(),
            newNonce: nonce
          });
          
          const expiryEpochMillis = Date.now() + 3600000; // 1 hour from now
          const expiryEpochSeconds = Math.floor(expiryEpochMillis / 1000); // Convert to SECONDS for Extended
          
          console.log('VaultId being used for signing:', vaultId);
          console.log('Asset IDs:', {
            collateral: assetIdCollateral,
            synthetic: assetIdSynthetic
          });
          
          addLog("Signing order with Extended's Stark key...", 'info');
          
          // 3. Sign the order using SNIP12
          const orderSignature = signOrder({
            side: payload.side.toUpperCase() as 'BUY' | 'SELL',
            nonce,
            assetIdCollateral,
            assetIdSynthetic,
            collateralAmountStark,
            feeStark,
            syntheticAmountStark,
            expiryEpochMillis,
            vaultId,
            starkPrivateKey,
            starknetDomain: {
              name: starknetDomain.name,
              version: starknetDomain.version,
              chainId: starknetDomain.chainId,
              revision: starknetDomain.revision
            }
          });
          
          // 4. Construct API payload (EXACT format Extended expects)
          // CRITICAL: Do NOT include nonce/salt - it's SIGNATURE ONLY
          const apiPayload = {
              market: payload.asset,
              side: payload.side.toUpperCase(),
              type: "LIMIT",
              quantity: amount.toString(),
              price: price.toString(),
              time_in_force: "GTT",
              expiry_epoch_seconds: expiryEpochSeconds
          };
          // Note: NO id, NO fee, NO nonce/salt, NO settlement in body
          // Stark signature goes ONLY in headers

          addLog("Submitting order to Extended...", 'info');
          
          // 5. Submit order with Stark signature headers
          const result = await ExtendedApi.submitOrder(
            apiPayload, 
            apiKey,
            accountId,
            {
              r: '0x' + orderSignature.signature.r,
              s: '0x' + orderSignature.signature.s,
              starkKey: orderSignature.starkKey
            }
          );

          if (result.success) {
            addLog(`Order Placed! ID: ${result.txHash}`, 'success');
          } else {
            addLog(`Order Rejected: ${result.error}`, 'error');
          }
      } catch (e: any) {
          console.error('Order error:', e);
          addLog(`Error: ${e.message}`, 'error');
      }
    },
  };
});
