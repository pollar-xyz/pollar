import { StellarWalletsKit } from '@creit.tech/stellar-wallets-kit';
import type {
  ConnectWalletResponse,
  SignAuthEntryOptions,
  SignAuthEntryResponse,
  SignMessageOptions,
  SignMessageResponse,
  SignTransactionOptions,
  SignTransactionResponse,
  WalletAdapter,
  WalletAdapterMeta,
  WalletId,
} from '@pollar/core';
import { getInitNetwork, getKitLogger } from './factory';

/**
 * Wraps Stellar Wallets Kit so it satisfies the `@pollar/core` `WalletAdapter`
 * contract. The kit is a global singleton - `setWallet` is called before every
 * operation so the correct module handles the request, which lets a single
 * `StellarWalletsKit.init(...)` cover many wallet modules.
 */
export class StellarWalletsKitAdapter implements WalletAdapter {
  readonly type: WalletId;
  readonly meta: WalletAdapterMeta;
  readonly custody = 'external' as const;
  private _address: string | null = null;

  constructor(walletId: WalletId, meta: WalletAdapterMeta) {
    this.type = walletId;
    this.meta = meta;
  }

  async isAvailable(): Promise<boolean> {
    // `refreshSupportedWallets()` probes every module's own `isAvailable()`
    // hook (modules promise <1000ms per the kit contract) and returns a
    // static snapshot. Claiming availability blindly would let `connect()`
    // fail later; probing lets the picker / UI short-circuit on
    // `wallet_not_installed` immediately.
    try {
      const supported = await StellarWalletsKit.refreshSupportedWallets();
      const wallet = supported.find((w) => w.id === String(this.type));
      return wallet?.isAvailable ?? false;
    } catch (err) {
      getKitLogger().warn(`[StellarWalletsKit] isAvailable probe failed for "${this.type}"`, err);
      return false;
    }
  }

  async connect(): Promise<ConnectWalletResponse> {
    StellarWalletsKit.setWallet(String(this.type));
    const { address } = await StellarWalletsKit.fetchAddress();
    if (!address) {
      throw new Error(`[StellarWalletsKit] Empty address returned for wallet "${this.type}"`);
    }
    this._address = address;
    return { address };
  }

  async disconnect(): Promise<void> {
    try {
      await StellarWalletsKit.disconnect();
    } finally {
      this._address = null;
    }
  }

  async getPublicKey(): Promise<string | null> {
    if (this._address) return this._address;
    try {
      // The kit keeps one active address for whichever module connected last, so
      // it is this wallet's only while this wallet is the selected module.
      if (StellarWalletsKit.selectedModule.productId !== String(this.type)) return null;
      const { address } = await StellarWalletsKit.getAddress();
      this._address = address ?? null;
      return this._address;
    } catch {
      return null;
    }
  }

  async signTransaction(xdr: string, options?: SignTransactionOptions): Promise<SignTransactionResponse> {
    if (options?.networkPassphrase !== undefined && options.networkPassphrase !== getInitNetwork()) {
      throw new Error(
        `[StellarWalletsKit] networkPassphrase override "${options.networkPassphrase}" does not match the network configured at init ("${getInitNetwork()}"). The kit is a global singleton — configure one network at \`stellarWalletsKitAdapters({ network })\` and use that for every call.`,
      );
    }
    StellarWalletsKit.setWallet(String(this.type));
    const result = await StellarWalletsKit.signTransaction(xdr, {
      networkPassphrase: getInitNetwork(),
      ...(options?.accountToSign !== undefined && { address: options.accountToSign }),
    });
    return { signedTxXdr: result.signedTxXdr };
  }

  async signAuthEntry(entryXdr: string, options?: SignAuthEntryOptions): Promise<SignAuthEntryResponse> {
    // Mirror signTransaction's guard: the kit is a global singleton bound to one
    // network at init, so reject a per-call network override that doesn't match.
    if (options?.networkPassphrase !== undefined && options.networkPassphrase !== getInitNetwork()) {
      throw new Error(
        `[StellarWalletsKit] networkPassphrase override "${options.networkPassphrase}" does not match the network configured at init ("${getInitNetwork()}"). The kit is a global singleton — configure one network at \`stellarWalletsKitAdapters({ network })\` and use that for every call.`,
      );
    }
    StellarWalletsKit.setWallet(String(this.type));
    const result = await StellarWalletsKit.signAuthEntry(entryXdr, {
      networkPassphrase: getInitNetwork(),
      ...(options?.accountToSign !== undefined && { address: options.accountToSign }),
    });
    return { signedAuthEntry: result.signedAuthEntry };
  }

  async signStellarMessage(message: string, options?: SignMessageOptions): Promise<SignMessageResponse> {
    // Same singleton network guard as the other signing paths.
    if (options?.networkPassphrase !== undefined && options.networkPassphrase !== getInitNetwork()) {
      throw new Error(
        `[StellarWalletsKit] networkPassphrase override "${options.networkPassphrase}" does not match the network configured at init ("${getInitNetwork()}"). The kit is a global singleton — configure one network at \`stellarWalletsKitAdapters({ network })\` and use that for every call.`,
      );
    }
    StellarWalletsKit.setWallet(String(this.type));
    // The kit produces the SEP-53 signature natively and returns it as a base64
    // `signedMessage` plus the signer address.
    const result = await StellarWalletsKit.signMessage(message, {
      networkPassphrase: getInitNetwork(),
      ...(options?.accountToSign !== undefined && { address: options.accountToSign }),
    });
    return {
      signature: result.signedMessage,
      ...(result.signerAddress !== undefined && { signerAddress: result.signerAddress }),
    };
  }
}
