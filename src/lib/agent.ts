import { ethers } from 'ethers';
import { hash, num } from 'starknet';
import type { DelegationSignature, OrderPayload, SignedOrder, DelegationScope } from './types';
import { DelegationStorage } from './storage';
import { StarkUtils } from './stark_utils';

export class Agent {
  private ephemeralWallet: { privateKey: string; publicKey: string } | null = null;
  private delegation: DelegationSignature | null = null;

  constructor() {
    this.loadSession();
  }

  private loadSession() {
    this.delegation = DelegationStorage.getDelegation();
    const storedKey = DelegationStorage.getEphemeralKey();

    if (this.delegation) {
        // Check for expiry
        try {
            const params = this.parseDelegationMessage(this.delegation.message);
            if (Date.now() > params.expiryDate.getTime()) {
                console.log("Agent: Stored delegation expired. Clearing.");
                this.delegation = null;
                DelegationStorage.clearDelegation();
            }
        } catch (e) {
            console.error("Agent: Failed to parse stored delegation", e);
            this.delegation = null; // Corrupt?
        }
    }

    if (storedKey) {
      try {
        const pub = StarkUtils.getPublicKey(storedKey);
        this.ephemeralWallet = { privateKey: storedKey, publicKey: pub };
      } catch (e) {
        console.error("Agent: Stored key invalid, regenerating...", e);
        this.generateNewKey();
      }
    } else {
      this.generateNewKey();
    }
  }

  private generateNewKey() {
    const keypair = StarkUtils.generateKeyPair();
    this.ephemeralWallet = keypair;
    DelegationStorage.saveEphemeralKey(keypair.privateKey);
  }

  public getEphemeralPublicKey(): string {
    if (!this.ephemeralWallet) throw new Error("Agent not initialized");
    return this.ephemeralWallet.publicKey;
  }

  public getEphemeralPrivateKey(): string {
    if (!this.ephemeralWallet) throw new Error("Agent not initialized");
    return this.ephemeralWallet.privateKey;
  }

  public getDelegationStatus(): DelegationSignature | null {
    return this.delegation;
  }

  // Step 1: Create the message for the user to sign
  public createDelegationMessage(scope: DelegationScope, nonce: number): string {
    if (!this.ephemeralWallet) throw new Error("Agent wallet not ready");
    
    // Human readable message as per requirements
    // "I authorize AGENT_ID_123..."
    return `I authorize ${this.ephemeralWallet.publicKey} to place and cancel trades on Extended Exchange
using my wallet.
Max order size: ${scope.maxSize} ETH
Max leverage: ${scope.maxLeverage}x
Allowed markets: ${scope.allowedMarkets.join(', ')}
Valid until: ${new Date(scope.expiry).toISOString()}
Nonce: ${nonce}`;
  }

  // Step 2: Register the signature provided by the wallet
  public setDelegation(delegation: DelegationSignature) {
    // Verify the signature matches the message and signer?
    // In a real app we would recoverAddress, but for now we trust the flow or implement verifyMessage
    const recovered = ethers.verifyMessage(delegation.message, delegation.signature);
    if (recovered.toLowerCase() !== delegation.signer.toLowerCase()) {
      throw new Error("Invalid signature: check signer");
    }

    // Also verify the message contains our ephemeral key (rudimentary check)
    if (!delegation.message.includes(delegation.delegatedKey)) {
      throw new Error("Delegation message does not match current agent key");
    }

    this.delegation = delegation;
    DelegationStorage.saveDelegation(delegation);
  }

  public clearDelegation() {
    this.delegation = null;
    DelegationStorage.clearDelegation();
    // rotate key for security
    this.generateNewKey();
  }

  // Step 3: Validate and Sign Order
  public async signOrder(payload: OrderPayload): Promise<SignedOrder> {
    console.log("Agent: signOrder called with", payload);
    if (!this.delegation || !this.ephemeralWallet) { // ephemeralWallet is now StarkKeyPair?
      console.error("Agent: No delegation or wallet");
      throw new Error("No active delegation");
    }

    // 1. Validate Scope
    console.log("Agent: Validating payload against message...");
    this.validatePayloadAgainstMessage(payload, this.delegation.message);
    console.log("Agent: Validation passed.");

    // 2. Sign
    // Hashing Logic (Approximated for now, will refine with exact API feedback)
        // We need asset IDs (mocked for now)
    const baseAssetId = "0x455448"; // 'ETH' hex (placeholder)
    // In real app, we look up Asset IDs from "Information Module"

    
    // We need to parse amount to quantum (StarkAmount)
    // For now, sign a simple hash of the payload to prove connectivity.
    // If the API rejects "Invalid Signature", we know connectivity works!
    
    // Using simple hash for demo until we reverse-engineer the exact struct
    const payloadHash = hash.computeHashOnElements([
         num.toBigInt(baseAssetId),
         num.toBigInt(Math.floor(parseFloat(payload.amount) * 1e18)) // mock quantum
    ]);
    
    console.log("Agent: Signing payload hash:", payloadHash);
    
    try {
        // Sign with StarkNet Key
        // ephemeralWallet here should be { privateKey, publicKey }
        // We'll fix the type def in a second
        // Sign with StarkNet Key
        const signature = StarkUtils.sign(this.ephemeralWallet.privateKey, payloadHash); 
        // Signature is {r, s} where r, s are BigInts
        const signatureString = JSON.stringify({
          r: signature.r.toString(),
          s: signature.s.toString()
        }); 

        console.log("Agent: Signature generated:", signatureString);

        return {
        payload,
        signature: signatureString,
        delegation: this.delegation,
        timestamp: Date.now()
        };
    } catch (e: any) {
        console.error("Agent: Signing failed", e);
        throw e;
    }
  }

  // Helper to parse delegation message
  private parseDelegationMessage(message: string) {
        const sizeMatch = message.match(/Max order size: ([\d\.]+) ETH/);
        const levMatch = message.match(/Max leverage: (\d+)x/);
        const marketMatch = message.match(/Allowed markets: (.*)/); // simplistic
        const expiryMatch = message.match(/Valid until: (.*)/);

        if (!sizeMatch || !levMatch || !marketMatch || !expiryMatch) {
            throw new Error("Could not parse delegation params from message");
        }

        return {
            maxSize: parseFloat(sizeMatch[1]),
            maxLev: parseInt(levMatch[1]),
            markets: marketMatch[1].split(',').map(s => s.trim()),
            expiryDate: new Date(expiryMatch[1])
        };
  }

  // ... validatePayloadAgainstMessage remains the same ...
  private validatePayloadAgainstMessage(payload: OrderPayload, message: string) {
    try {
        const params = this.parseDelegationMessage(message);
        
        console.log("Agent: Parsed limits", { ...params, expiryDate: params.expiryDate.toISOString() });

        if (parseFloat(payload.amount) > params.maxSize) {
            throw new Error(`Order size ${payload.amount} exceeds limit ${params.maxSize}`);
        }

        if ((payload.leverage || 1) > params.maxLev) {
            throw new Error(`Leverage ${payload.leverage || 1} exceeds limit ${params.maxLev}`);
        }

        if (Date.now() > params.expiryDate.getTime()) {
            throw new Error("Delegation expired");
        }

        if (!message.includes(payload.asset)) { 
            // "Allowed markets: ETH-USD, BTC-USD"
            if (!params.markets.includes(payload.asset)) {
                throw new Error(`Market ${payload.asset} not allowed`);
            }
        }
    } catch (e) {
        console.error("Agent: Validation logic error", e);
        throw e;
    }
  }
}

