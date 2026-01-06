// TODO: User to provide actual API configurations
const API_URL = "/api"; // Proxy to https://api.starknet.sepolia.extended.exchange/api/v1


import { ethers } from 'ethers';

// Helper to sign L1 message
const signL1Auth = async (signer: ethers.Signer, path: string) => {
    const time = new Date().toISOString().split('.')[0] + 'Z'; // "YYYY-MM-DDTHH:mm:ssZ"
    const message = `${path}@${time}`;
    // Using simple string signing as seen in Python SDK 'encode_defunct' -> 'sign_message'
    const signature = await signer.signMessage(message);
    return { signature, time };
};

export const ExtendedApi = {
  // Real Login Flow: Get Accounts -> Pick First -> Get API Key

  // Helper: Get Accounts
  getAccounts: async (signer: ethers.JsonRpcSigner): Promise<{ accounts: any[]; error?: string }> => {
      try {
        const path = "/api/v1/user/accounts";
        const { signature, time } = await signL1Auth(signer, path);
        
        const response = await fetch(`${API_URL}/user/accounts`, {
            method: 'GET',
            headers: {
                'L1_SIGNATURE': signature,
                'L1_MESSAGE_TIME': time
            }
        });
        
        const data = await response.json();
        if(!response.ok) return { accounts: [], error: data.message };
        // API returns {status: 'OK', data: [...]} structure
        return { accounts: data.data || data }; // Handle both wrapped and unwrapped responses
      } catch (e: any) {
          return { accounts: [], error: e.message };
      }
  },

  // Derive Stark private key from Ethereum signature (Extended's method)
  deriveStarkPrivateKey: async (signer: ethers.JsonRpcSigner): Promise<string> => {
    // Extended uses a specific message to derive Stark keys
    const message = "Sign this message to access your Extended account";
    const signature = await signer.signMessage(message);
    
    // Remove 0x prefix and extract r component (first 64 hex chars)
    const sigWithoutPrefix = signature.replace(/^0x/, '');
    const r = sigWithoutPrefix.substring(0, 64);
    
    // Convert to bigint for Stark key derivation
    // Extended uses grind_key which is essentially: key % EC_ORDER
    const rBigInt = BigInt('0x' + r);
    
    // Stark curve order (same as in starknet.js)
    const EC_ORDER = BigInt('0x0800000000000010ffffffffffffffffb781126dcae7b2321e66a241adc64d2f');
    
    // Grind the key (modulo operation)
    const starkPrivateKey = rBigInt % EC_ORDER;
    
    // Return as hex string with 0x prefix
    return '0x' + starkPrivateKey.toString(16).padStart(64, '0');
  },

  // Real Login Flow: Get Accounts -> Pick First -> Get API Key
  completeLogin: async (signer: ethers.JsonRpcSigner): Promise<{ apiKey?: string; vaultId?: string; starkPrivateKey?: string; accountId?: string; error?: string }> => {
    try {
      // 1. Get Accounts
      console.log("ExtendedApi: Fetching accounts...");
      const accountsRes = await ExtendedApi.getAccounts(signer);
      if (accountsRes.error) return { error: accountsRes.error };
      
      console.log("Accounts response:", accountsRes.accounts);
      
      if (!accountsRes.accounts || accountsRes.accounts.length === 0) {
          return { error: "No accounts found. Onboarding required (not implemented)." };
      }
      
      const account = accountsRes.accounts[0];
      console.log("Selected account (FULL):", JSON.stringify(account, null, 2));
      
      // API uses camelCase: accountId, l2Vault, l2Key
      const accountId = account.accountId || account.id;
      const vaultId = account.l2Vault || account.l2_vault || account.positionId || account.position_id;
      const l2Key = account.l2Key || account.l2_key; // This is the Stark public key
      
      console.log('Extracted fields:', {
        accountId,
        vaultId,
        l2Key
      });
      
      if (!accountId) {
        return { error: `Invalid account structure: ${JSON.stringify(account)}` };
      }

      // 2. Get API Key
      console.log("ExtendedApi: Requesting API Key...");
      const path = "/api/v1/user/account/api-key";
      const { signature, time } = await signL1Auth(signer, path);
      
      const res = await fetch(`${API_URL}/user/account/api-key`, {
          method: 'POST',
          headers: {
             'Content-Type': 'application/json',
             'L1_SIGNATURE': signature,
             'L1_MESSAGE_TIME': time,
             'X-X10-ACTIVE-ACCOUNT': accountId.toString()
          },
          body: JSON.stringify({ description: "Web Agent Session" })
      });
      
      const data = await res.json();
      console.log("API Key response:", data);
      
      if (!res.ok) return { error: data.message || "Failed to get API Key" };
      
      // Handle both wrapped {status: 'OK', data: {key: ...}} and direct {key: ...} responses
      const apiKeyData = data.data || data;
      const apiKey = apiKeyData.key || apiKeyData.apiKey;
      
      if (!apiKey) {
        return { error: `No API key in response: ${JSON.stringify(data)}` };
      }
      
      // 3. Use the Stark private key from Extended's API Management
      // User must manually copy this from: https://starknet.sepolia.extended.exchange/api-management
      // For now, we'll prompt the user to enter it or store it securely
      console.log('ExtendedApi: Using Stark private key from Extended API Management');
      console.log('NOTE: Get your Stark Key Private from https://starknet.sepolia.extended.exchange/api-management');
      
      // TODO: For now, hardcoding the key from API Management page
      // In production, this should be stored securely (e.g., environment variable, secure storage)
      // Stark private key must be exactly 64 hex characters (66 with 0x prefix)
      const starkPrivateKey = '0x5f458cb5c2822efaabe44fee36b4d7ee7e4c36503f550cb0d3f664b6e73cf0e';
      
      // Verify the public key matches l2Key
      try {
        const starknet = await import('starknet');
        const derivedPublicKey = starknet.ec.starkCurve.getStarkKey(starkPrivateKey);
        console.log('Stark public key from private key:', derivedPublicKey);
        console.log('Account l2Key:', l2Key);
        console.log('Keys match:', derivedPublicKey === l2Key);
      } catch (e: any) {
        console.warn('Could not verify Stark key:', e.message);
      }
      
      return { apiKey, vaultId: vaultId, starkPrivateKey, accountId: accountId.toString() };
    } catch (e: any) {
        return { error: e.message };
    }
  },

  // Get market information for order signing
  getMarketInfo: async (marketName: string): Promise<any> => {
    try {
      const response = await fetch(`${API_URL}/info/markets?market=${marketName}`);
      const data = await response.json();
      
      if (!response.ok || !data.data || data.data.length === 0) {
        console.error('Failed to fetch market info:', data);
        return null;
      }
      
      return data.data[0];
    } catch (e: any) {
      console.error('Error fetching market info:', e);
      return null;
    }
  },

  // Get Starknet domain for SNIP12 signing
  getStarknetDomain: async (): Promise<{ name: string; version: string; chainId: string; revision: string } | null> => {
    try {
      const response = await fetch(`${API_URL}/starknet/domain`);
      
      if (!response.ok) {
        console.log('Starknet domain endpoint not found, using testnet defaults');
        // Return testnet default (EXACT domain Extended uses for Sepolia)
        return {
          name: 'Perpetuals',
          version: 'v0',
          chainId: 'SN_SEPOLIA',
          revision: '1'
        };
      }
      
      const data = await response.json();
      return data.data || data;
    } catch (e: any) {
      console.log('Using testnet default Starknet domain');
      // Return testnet default (EXACT domain Extended uses for Sepolia)
      return {
        name: 'Perpetuals',
        version: 'v0',
        chainId: 'SN_SEPOLIA',
        revision: '1'
      };
    }
  },

  submitOrder: async (orderPayload: any, apiKey: string, accountId: string, starkSignature?: { r: string; s: string; starkKey: string }): Promise<{ success: boolean; txHash?: string; error?: string; data?: any }> => {
    try {
      console.log("Submitting order payload:", JSON.stringify(orderPayload, null, 2));
      
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-API-KEY': apiKey,
        'X-ACCOUNT-ID': accountId,
      };
      
      // Add Stark signature headers if provided (merged signature format)
      if (starkSignature) {
        headers['X-STARK-KEY'] = starkSignature.starkKey;
        // Merge R and S into single signature header (r and s are hex without 0x prefix)
        const rHex = starkSignature.r.startsWith('0x') ? starkSignature.r : `0x${starkSignature.r}`;
        const sHex = starkSignature.s.startsWith('0x') ? starkSignature.s : `0x${starkSignature.s}`;
        headers['X-STARK-SIGNATURE'] = `${rHex},${sHex}`;
      }
      
      // Log ALL headers before submission (FINAL verification)
      console.log('🔑 FINAL ORDER HEADERS:', {
        'Content-Type': headers['Content-Type'],
        'X-API-KEY': headers['X-API-KEY'] ? `${headers['X-API-KEY'].slice(0, 8)}...` : 'MISSING',
        'X-ACCOUNT-ID': headers['X-ACCOUNT-ID'] || 'MISSING',
        'X-STARK-KEY': headers['X-STARK-KEY'] ? `${headers['X-STARK-KEY'].slice(0, 10)}...` : 'MISSING',
        'X-STARK-SIGNATURE': headers['X-STARK-SIGNATURE'] ? `${headers['X-STARK-SIGNATURE'].slice(0, 20)}...` : 'MISSING'
      });
      
      // Expecting orderPayload to be the FULL structure (NewOrderModel)
      const response = await fetch(`${API_URL}/user/order`, {
        method: 'POST',
        headers,
        body: JSON.stringify(orderPayload)
      });

      // Try to get response text first
      const responseText = await response.text();
      console.log("Order response status:", response.status);
      console.log("Order response text:", responseText);
      
      let data;
      try {
        data = responseText ? JSON.parse(responseText) : {};
      } catch (parseError) {
        return { success: false, error: `Invalid JSON response: ${responseText}` };
      }

      if (!response.ok) {
        const errorMsg = data.message || data.error || data.detail || responseText || `Request failed with status ${response.status}`;
        console.error('Order submission failed:', { status: response.status, data, responseText });
        return { success: false, error: errorMsg };
      }

      return {
        success: true,
        txHash: data.id || data.data?.id, // Response is PlacedOrderModel { id, external_id }
        data: data
      };
    } catch (e: any) {
      console.error("Extended API Error:", e);
      return { success: false, error: e.message };
    }
  }
};
