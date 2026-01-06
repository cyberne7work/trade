import { ec as starkEc, hash as starkHash, selector as starkSelector } from 'starknet';

// Extended Exchange SNIP12 signing implementation
// Based on: https://github.com/x10xchange/examples/tree/main/typescript

// DO NOT apply two's complement manually!
// SNIP-12 with i128 types handles signed encoding automatically
// Just pass signed BigInt directly to Poseidon

export interface StarknetDomain {
    name: string;
    version: string;
    chainId: string;
    revision: string;
}

export interface OrderSignatureParams {
    side: 'BUY' | 'SELL';
    nonce: string;
    assetIdCollateral: string;  // hex string
    assetIdSynthetic: string;   // hex string
    collateralAmountStark: string; // stark amount (integer)
    feeStark: string;           // stark amount (integer)
    syntheticAmountStark: string; // stark amount (integer)
    expiryEpochMillis: number;
    vaultId: string;
    starkPrivateKey: string;
    starknetDomain: StarknetDomain;
}

// Get Stark public key from private key
export function getStarkPublicKey(privateKey: string): string {
    return starkEc.starkCurve.getStarkKey(privateKey);
}

// Extended LimitOrder.expiry uses SECONDS (Unix epoch seconds), NOT hours
// This is the definitive answer per Python SDK and backend behavior
function calcStarknetExpiration(expiryEpochMillis: number): number {
    return Math.floor(expiryEpochMillis / 1000); // seconds
}

// Compute domain hash
function getStarknetDomainObjHash(domain: StarknetDomain): string {
    const domainSelector = starkSelector.getSelector(
        '"StarknetDomain"("name":"shortstring","version":"shortstring","chainId":"shortstring","revision":"felt")'
    );
    
    const nameEncoded = BigInt(starkSelector.getSelectorFromName(domain.name));
    const versionEncoded = BigInt(starkSelector.getSelectorFromName(domain.version));
    const chainIdEncoded = BigInt(starkSelector.getSelectorFromName(domain.chainId));
    
    return starkHash.computePoseidonHashOnElements([
        domainSelector,
        nameEncoded.toString(),
        versionEncoded.toString(),
        chainIdEncoded.toString(),
        domain.revision,
    ]);
}

// Get message hash for typed data
function getObjMsgHash(domainHash: string, accountAddress: string, messageHash: string): string {
    const prefix = BigInt(starkSelector.getSelectorFromName('StarkNet Message'));
    
    return starkHash.computePoseidonHashOnElements([
        prefix.toString(),
        domainHash,
        accountAddress,
        messageHash,
    ]);
}

// Get order message hash (SNIP12 typed data)
export function getOrderMsgHash(params: OrderSignatureParams): string {
    const {
        side,
        nonce,
        assetIdCollateral,
        assetIdSynthetic,
        collateralAmountStark,
        feeStark,
        syntheticAmountStark,
        expiryEpochMillis,
        vaultId,
        starknetDomain,
    } = params;

    const starkPublicKey = getStarkPublicKey(params.starkPrivateKey);
    const isBuyingSynthetic = side === 'BUY';
    const expirationTimestamp = calcStarknetExpiration(expiryEpochMillis);
    
    console.log('Expiry conversion:', {
        expiryEpochMillis,
        expirySeconds: expirationTimestamp,
        note: 'Extended uses SECONDS (definitive answer per Python SDK)'
    });

    // Convert to BigInt for signed arithmetic
    const syntheticAmountBigInt = BigInt(syntheticAmountStark);
    const collateralAmountBigInt = BigInt(collateralAmountStark);

    // For buy orders: base (synthetic) is positive, quote (collateral) is negative
    // For sell orders: base (synthetic) is negative, quote (collateral) is positive
    const baseAmountSigned = isBuyingSynthetic ? syntheticAmountBigInt : -syntheticAmountBigInt;
    const quoteAmountSigned = isBuyingSynthetic ? -collateralAmountBigInt : collateralAmountBigInt;

    // Pass signed BigInt DIRECTLY - do NOT apply two's complement manually!
    // SNIP-12 hashing handles i128 encoding automatically
    const baseDelta = baseAmountSigned;
    const quoteDelta = quoteAmountSigned;
    
    console.log('StarkEx order amounts (signed BigInt, NO manual encoding):', {
        side,
        baseDelta: baseDelta.toString(),
        quoteDelta: quoteDelta.toString(),
        note: 'Passed directly to Poseidon - SNIP12 handles i128 encoding'
    });

    // Compute domain hash
    const domainHash = getStarknetDomainObjHash({
        name: starknetDomain.name,
        version: starknetDomain.version,
        chainId: starknetDomain.chainId,
        revision: parseInt(starknetDomain.revision),
    } as any);

    // DEFINITIVE: Extended uses LimitOrder (per Python SDK and backend)
    // Field names: vault_id, base_delta, quote_delta, expiry (NOT hours!)
    const orderTypeString = 'LimitOrder(vault_id:felt,base_asset_id:felt,base_delta:i128,quote_asset_id:felt,quote_delta:i128,fee_asset_id:felt,fee_amount:u128,expiry:u64,salt:felt)';
    const orderSelector = starkSelector.getSelector(orderTypeString);
    
    console.log('Extended LimitOrder Type (FINAL):', orderTypeString);
    console.log('Order Selector Hash:', orderSelector);
    
    console.log('SNIP12 Hash Input (includes fee fields):', {
        orderSelector,
        vaultId,
        baseAssetId: assetIdSynthetic,
        baseDelta: baseDelta.toString(),
        quoteAssetId: assetIdCollateral,
        quoteDelta: quoteDelta.toString(),
        feeAssetId: assetIdCollateral,
        feeAmount: feeStark,
        expiry: expirationTimestamp.toString(),
        salt: nonce
    });
    
    // Compute order hash - pass signed BigInt directly (NO manual encoding)
    const orderHash = starkHash.computePoseidonHashOnElements([
        orderSelector,
        vaultId,
        assetIdSynthetic,
        baseDelta.toString(),
        assetIdCollateral,
        quoteDelta.toString(),
        assetIdCollateral,  // fee asset is same as collateral
        feeStark,
        expirationTimestamp.toString(),
        nonce,
    ]);

    // Combine domain, account, and order hashes
    return getObjMsgHash(domainHash, starkPublicKey, orderHash);
}

// Sign message with Stark private key
export function signStarkMessage(messageHash: string, privateKey: string): { r: string; s: string } {
    const signature = starkEc.starkCurve.sign(messageHash, privateKey);
    
    return {
        r: signature.r.toString(16),
        s: signature.s.toString(16),
    };
}

// High-level function to sign an order
export function signOrder(params: OrderSignatureParams): {
    orderHash: string;
    signature: { r: string; s: string };
    starkKey: string;
} {
    const orderHash = getOrderMsgHash(params);
    const signature = signStarkMessage(orderHash, params.starkPrivateKey);
    const starkKey = getStarkPublicKey(params.starkPrivateKey);

    return {
        orderHash,
        signature,
        starkKey,
    };
}
