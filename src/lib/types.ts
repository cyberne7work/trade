export interface DelegationScope {
  maxSize: string; // e.g., "1.0" ETH
  maxLeverage: number; // e.g. 5
  allowedMarkets: string[]; // e.g. ["ETH-USD"]
  expiry: number; // Timestamp
}

export interface DelegationRequest extends DelegationScope {
  nonce: number;
}

export interface DelegationSignature {
  signer: string; // User's wallet address
  signature: string; // The signature string
  message: string; // The signed message (reconstructible, but stored for ease)
  delegatedKey: string; // The ephemeral public key authorized to sign
}

export interface OrderPayload {
  asset: string;
  amount: string;
  side: 'buy' | 'sell';
  price?: string; // Market order if undefined
  leverage?: number;
}

export interface SignedOrder {
  payload: OrderPayload;
  signature: string; // Signed by the Agent's ephemeral key
  delegation: DelegationSignature; // Proof that Agent is authorized
  timestamp: number;
}
