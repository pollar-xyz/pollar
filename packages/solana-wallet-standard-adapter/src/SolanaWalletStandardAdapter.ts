import type {
  ConnectWalletResponse,
  SolanaSignInInput,
  SolanaSignInOutput,
  SolanaSignMessageResponse,
  WalletAdapter,
  WalletAdapterMeta,
  WalletChain,
  WalletId,
} from '@pollar/core';
import {
  SolanaSignIn,
  SolanaSignMessage,
  SolanaSignTransaction,
  type SolanaSignInFeature,
  type SolanaSignMessageFeature,
  type SolanaSignTransactionFeature,
} from '@solana/wallet-standard-features';
import type { Wallet, WalletAccount } from '@wallet-standard/base';
import {
  StandardConnect,
  StandardDisconnect,
  type StandardConnectFeature,
  type StandardDisconnectFeature,
} from '@wallet-standard/features';

/** A Solana chain identifier as used by the Wallet Standard (e.g. `solana:mainnet`). */
type SolanaChainId = `solana:${string}`;

function isSolanaChain(chain: string): boolean {
  return chain.startsWith('solana:');
}

function solanaAccountOf(accounts: readonly WalletAccount[]): WalletAccount | null {
  return accounts.find((a) => a.chains.some(isSolanaChain)) ?? accounts[0] ?? null;
}

/**
 * The SIWS message text (the format `solana:signIn` wallets render), for wallets
 * that can only `signMessage`. The server checks the signature, the nonce and the
 * address in it.
 */
function signInMessageText(input: SolanaSignInInput, address: string): string {
  let text = `${input.domain ?? ''} wants you to sign in with your Solana account:\n${address}`;
  if (input.statement) text += `\n\n${input.statement}`;
  const fields: string[] = [];
  if (input.uri) fields.push(`URI: ${input.uri}`);
  if (input.version) fields.push(`Version: ${input.version}`);
  if (input.chainId) fields.push(`Chain ID: ${input.chainId}`);
  if (input.nonce) fields.push(`Nonce: ${input.nonce}`);
  if (input.issuedAt) fields.push(`Issued At: ${input.issuedAt}`);
  if (input.expirationTime) fields.push(`Expiration Time: ${input.expirationTime}`);
  if (input.notBefore) fields.push(`Not Before: ${input.notBefore}`);
  if (input.requestId) fields.push(`Request ID: ${input.requestId}`);
  if (input.resources?.length) fields.push(['Resources:', ...input.resources.map((r) => `- ${r}`)].join('\n'));
  if (fields.length) text += `\n\n${fields.join('\n')}`;
  return text;
}

/**
 * Wraps a Wallet Standard Solana wallet (Phantom, Solflare, Backpack, ...) so it can
 * back a Pollar external-wallet login. The Wallet Standard is the headless
 * substrate `@solana/wallet-adapter` is built on, so this stays framework-agnostic
 * exactly like `@pollar/stellar-wallets-kit-adapter`.
 *
 * The signing surface is Solana-native, NOT the Stellar `WalletAdapter` shape:
 * login is SIWS (`signIn`, a signed MESSAGE) rather than SEP-10 (a signed
 * transaction), and transactions are serialized Solana messages, not XDR. Its
 * `chain: 'SOLANA'` is what makes `@pollar/core` route it that way from
 * `PollarClientConfig.walletAdapters`.
 */
export class SolanaWalletStandardAdapter implements WalletAdapter {
  readonly type: WalletId;
  readonly meta: WalletAdapterMeta;
  readonly custody = 'external' as const;
  readonly chain: WalletChain = 'SOLANA';

  private readonly _wallet: Wallet;
  private _account: WalletAccount | null = null;

  constructor(wallet: Wallet, walletId: WalletId, meta: WalletAdapterMeta) {
    this._wallet = wallet;
    this.type = walletId;
    this.meta = meta;
  }

  async isAvailable(): Promise<boolean> {
    // Registered in the Wallet Standard registry with a Solana chain and the
    // standard connect feature. Discovery already filtered to Solana wallets, so
    // this is a cheap re-check rather than a probe.
    return StandardConnect in this._wallet.features && this._wallet.chains.some(isSolanaChain);
  }

  async connect(): Promise<ConnectWalletResponse> {
    const feature = this._wallet.features[StandardConnect] as StandardConnectFeature[typeof StandardConnect] | undefined;
    if (!feature) throw new Error(`[SolanaWalletStandardAdapter] "${this.type}" does not support standard:connect`);
    const { accounts } = await feature.connect();
    const account = solanaAccountOf(accounts);
    if (!account) throw new Error(`[SolanaWalletStandardAdapter] "${this.type}" returned no account on connect`);
    this._account = account;
    return { address: account.address };
  }

  async disconnect(): Promise<void> {
    try {
      const feature = this._wallet.features[StandardDisconnect] as
        | StandardDisconnectFeature[typeof StandardDisconnect]
        | undefined;
      await feature?.disconnect();
    } finally {
      this._account = null;
    }
  }

  async getPublicKey(): Promise<string | null> {
    // A wallet reconnected across a reload exposes its accounts without a fresh
    // connect(); adopt the first Solana one so getPublicKey works after resume.
    return this._currentAccount()?.address ?? null;
  }

  /**
   * The account to act as: the connected one while the wallet still lists it,
   * else the one the wallet lists. A user who switches account in the wallet is
   * followed, so a signature never names an account the wallet took away.
   */
  private _currentAccount(): WalletAccount | null {
    const listed = this._wallet.accounts;
    const connected = this._account;
    if (connected && (listed.length === 0 || listed.some((a) => a.address === connected.address))) return connected;
    this._account = solanaAccountOf(listed);
    return this._account;
  }

  /** Does this wallet expose native SIWS (`solana:signIn`)? If not, use `signMessage`. */
  get supportsSignIn(): boolean {
    return SolanaSignIn in this._wallet.features;
  }

  /**
   * SIWS: sign the server-issued Sign In With Solana input. This is the Solana
   * analogue of the Stellar SEP-10 challenge, but the wallet signs a structured
   * MESSAGE (domain, statement, nonce, ...) rather than a transaction. A wallet
   * without `solana:signIn` signs the same message text through `signMessage`.
   */
  async signIn(input: SolanaSignInInput): Promise<SolanaSignInOutput> {
    const feature = this._wallet.features[SolanaSignIn] as SolanaSignInFeature[typeof SolanaSignIn] | undefined;
    if (!feature) return this._signInWithMessage(input);
    const [output] = await feature.signIn(input);
    if (!output) throw new Error(`[SolanaWalletStandardAdapter] "${this.type}" returned no SIWS output`);
    this._account = output.account;
    // The Wallet Standard hands back readonly byte views; copy into real
    // Uint8Arrays so `@pollar/core` (which base64-encodes them for the server)
    // gets mutable, standard arrays.
    return {
      account: { address: output.account.address, publicKey: Uint8Array.from(output.account.publicKey) },
      signedMessage: Uint8Array.from(output.signedMessage),
      signature: Uint8Array.from(output.signature),
      ...(output.signatureType ? { signatureType: output.signatureType } : {}),
    };
  }

  private async _signInWithMessage(input: SolanaSignInInput): Promise<SolanaSignInOutput> {
    const account = await this._resolveAccount();
    const message = new TextEncoder().encode(signInMessageText(input, account.address));
    const { signature, signedMessage } = await this.signMessage(message);
    return {
      account: { address: account.address, publicKey: Uint8Array.from(account.publicKey) },
      signedMessage,
      signature,
    };
  }

  /** Raw message signing - the SIWS fallback for wallets without `solana:signIn`. */
  async signMessage(message: Uint8Array): Promise<SolanaSignMessageResponse> {
    const account = await this._resolveAccount();
    const feature = this._wallet.features[SolanaSignMessage] as SolanaSignMessageFeature[typeof SolanaSignMessage] | undefined;
    if (!feature) throw new Error(`[SolanaWalletStandardAdapter] "${this.type}" does not support solana:signMessage`);
    const [output] = await feature.signMessage({ account, message });
    if (!output) throw new Error(`[SolanaWalletStandardAdapter] "${this.type}" returned no signature`);
    return { signature: Uint8Array.from(output.signature), signedMessage: Uint8Array.from(output.signedMessage) };
  }

  /**
   * Sign a serialized Solana transaction that `@pollar/core` built or received: a
   * send, a ramp leg, a swap or a card funding. The user signs their part here;
   * the transaction comes back serialized, with any other signature it carried.
   */
  async signSolanaTransaction(transaction: Uint8Array, chain?: string): Promise<Uint8Array> {
    const account = await this._resolveAccount();
    const feature = this._wallet.features[SolanaSignTransaction] as
      | SolanaSignTransactionFeature[typeof SolanaSignTransaction]
      | undefined;
    if (!feature) throw new Error(`[SolanaWalletStandardAdapter] "${this.type}" does not support solana:signTransaction`);
    const solanaChain = chain && chain.startsWith('solana:') ? (chain as SolanaChainId) : undefined;
    const [output] = await feature.signTransaction({ account, transaction, ...(solanaChain ? { chain: solanaChain } : {}) });
    if (!output) throw new Error(`[SolanaWalletStandardAdapter] "${this.type}" returned no signed transaction`);
    return Uint8Array.from(output.signedTransaction);
  }

  /**
   * The connected account. A session restored after a reload never ran
   * connect() on this instance, but the wallet still has the app authorized: its
   * `accounts`, or a silent connect, give the account back without a prompt.
   */
  private async _resolveAccount(): Promise<WalletAccount> {
    const current = this._currentAccount();
    if (current) return current;
    const feature = this._wallet.features[StandardConnect] as StandardConnectFeature[typeof StandardConnect] | undefined;
    const { accounts } = (await feature?.connect({ silent: true })) ?? { accounts: [] };
    this._account = solanaAccountOf(accounts);
    if (!this._account) {
      throw new Error(`[SolanaWalletStandardAdapter] "${this.type}" is not connected - reconnect the wallet`);
    }
    return this._account;
  }
}
