import type { DelegationSignature } from './types';

const STORAGE_KEY = 'delegated_agent_signature';
const EPHEMERAL_KEY_PAIR_KEY = 'agent_ephemeral_keys';
const API_KEY_STORAGE = 'extended_exchange_api_key';
const VAULT_ID_STORAGE = 'extended_exchange_vault_id';

export const DelegationStorage = {
  saveDelegation: (delegation: DelegationSignature) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(delegation));
  },

  getDelegation: (): DelegationSignature | null => {
    const data = localStorage.getItem(STORAGE_KEY);
    return data ? JSON.parse(data) : null;
  },

  clearDelegation: () => {
    localStorage.removeItem(STORAGE_KEY);
    // Also clear ephemeral key usually? Or keep it? 
    // Usually if we revoke delegation we might want to rotate keys.
  },

  saveEphemeralKey: (privateKey: string) => {
    localStorage.setItem(EPHEMERAL_KEY_PAIR_KEY, privateKey);
  },

  getEphemeralKey: (): string | null => {
    return localStorage.getItem(EPHEMERAL_KEY_PAIR_KEY);
  },

  // API Credentials
  saveApiCredentials: (apiKey: string, vaultId: string) => {
    localStorage.setItem(API_KEY_STORAGE, apiKey);
    localStorage.setItem(VAULT_ID_STORAGE, vaultId);
  },

  getApiCredentials: () => {
    const apiKey = localStorage.getItem(API_KEY_STORAGE);
    const vaultId = localStorage.getItem(VAULT_ID_STORAGE);
    if (apiKey && vaultId) return { apiKey, vaultId };
    return null;
  },

  clearAll: () => {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(EPHEMERAL_KEY_PAIR_KEY);
    localStorage.removeItem(API_KEY_STORAGE);
    localStorage.removeItem(VAULT_ID_STORAGE);
  }
};
