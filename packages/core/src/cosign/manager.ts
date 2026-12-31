import { isEvmChain } from '../lib/evm-chains';
import type { PollarApiClient } from '../api/client';
import type { KeyManager } from '../keys/types';
import type { PollarLogger } from '../lib/logger';
import type {
  CosignCustody,
  CustodyMigrationChain,
  CustodyMigrationState,
  CosignDevicesContent,
  CosignQuorumReport,
  CosignRelayContent,
  CosignRelayPath,
  CosignRequest,
  CosignVerification,
  RecoveryPasskeyCeremony,
} from '../types';
import { PollarApiError } from '../types';
import { content } from './api-content';
import { bytesToHex, compressedPublicKeyHex, encodeStamp, rawSignatureToDer } from './encoding';
import { checkCustodySwitchStep, type CustodySwitchStep } from './custody';
import { CosignRecovery } from './recovery';
import { checkEvmAuthorizationRequest, checkEvmRequest, evmChainIdFor } from './evm';
import { checkSolanaRequest } from './solana';
import { stellarAuthEntryHashHex } from './stellar-auth-entry';
import { stellarTransactionHashHex } from './stellar-hash';
import { checkStellarTransaction } from './stellar-transaction';
import { sha256 } from '../lib/sha256';

/** SEP-53 domain-separation prefix: part of the standard. */
const SEP53_MESSAGE_PREFIX = 'Stellar Signed Message:\n';
import { isRecord, stringField } from '../api/error-fields';

const REQUEST_VOTE_TIMEOUT_MS = 60_000;
/** Refreshes asked before a vote while a ramp step's network fee is on its way; sdk-api waits about 5s on each. */
const GAS_PENDING_ATTEMPTS = 6;
/** A refresh rebuilds the transaction and can wait for its network fee: more than the 10s default. */
const REFRESH_TIMEOUT_MS = 20_000;
/**
 * A custody migration creates the wallet at the signing provider and moves the funds before it answers. The edge
 * in front of sdk-api cuts a request at 100s.
 */
const MIGRATION_TIMEOUT_MS = 90_000;

export interface CosignManagerDeps {
  api: PollarApiClient;
  keyManager: KeyManager;
  logger: PollarLogger;
  networkPassphrase: () => string;
  /** Every request the manager learns about or resolves, for the client's store. */
  onRequest: (request: CosignRequest) => void;
  /** The passkey ceremony recovery uses; injected by the runtime layer. */
  recoveryPasskey?: RecoveryPasskeyCeremony;
  /** The passkey's stamp of a signature, for a user who signs with one; null for the device's key. */
  passkeyStamp?: (body: string) => Promise<string | null>;
  /** PollarClientConfig.fetch, for the recovery calls that go out without the API client. */
  fetch?: typeof fetch;
  /** Asks the user before the recovery phrase is revealed; rejects when they decline. Without it nothing is exported. */
  confirmExport?: () => Promise<void>;
}

const SCHEME = 'SIGNATURE_SCHEME_TK_API_P256';

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

const ACCOUNT_FIELDS = ['curve', 'pathFormat', 'path', 'addressFormat'] as const;

/**
 * The `{ walletId, accounts }` of a create_wallet_accounts request with only
 * the fields the signing provider derives from, so the device proposes exactly the
 * derivation it read and nothing sdk-api added beside it.
 */
function accountsOf(value: unknown): { walletId: string; accounts: Array<Record<string, string>> } | null {
  const walletId = stringField(value, 'walletId');
  const list = isRecord(value) ? value.accounts : undefined;
  if (walletId === undefined || !Array.isArray(list) || list.length === 0) return null;
  const accounts: Array<Record<string, string>> = [];
  for (const acc of list) {
    const entry: Record<string, string> = {};
    for (const key of ACCOUNT_FIELDS) {
      const field = stringField(acc, key);
      if (field === undefined) return null;
      entry[key] = field;
    }
    accounts.push(entry);
  }
  return { walletId, accounts };
}

/** Opening the wallet's account or a trustline, as sdk-api labels it. A wrong label only makes the server refuse the stamp. */
function isWalletSetup(request: CosignRequest): boolean {
  return request.intent === 'account_create' || request.operation === 'change_trust';
}

/**
 * The user's half of a co-signed or self-custody wallet, headless: no UI, only promises and the
 * requests it resolves. The device key is a P-256 key of its own (namespace
 * `cosign`), registered at the signing provider as the user's root credential; every vote
 * is a signing request this device stamps itself and sdk-api forwards
 * unchanged.
 *
 * The device proposes every activity. On a co-signed wallet Pollar's approver
 * votes second; on a self-custody wallet (a 1-of-1 sub-org) the proposal
 * completes by itself, through the same calls. {@link verify} reads the
 * unsigned payload the request carries (the Stellar hash recomputed from the
 * XDR, the Solana or EVM transaction decoded) and {@link approve} builds the
 * signing request from those checked values alone, so a compromised sdk-api
 * cannot have the device sign a payload other than the one it shows.
 */
export class CosignManager {
  private readonly deps: CosignManagerDeps;
  private _publicKeyHex: string | null = null;
  /** The ways back into the wallet without this device, and the export of its key. */
  readonly recovery: CosignRecovery;

  constructor(deps: CosignManagerDeps) {
    this.deps = deps;
    this.recovery = new CosignRecovery({
      api: deps.api,
      publicKeyHex: () => this.publicKeyHex(),
      relay: (path, body) => this.relay(path, body),
      relayStamped: (path, body, stamp, stampHeader) => this.relayStamped(path, body, stamp, stampHeader),
      devices: () => this.devices(),
      ...(deps.recoveryPasskey ? { passkey: deps.recoveryPasskey } : {}),
      ...(deps.fetch ? { fetch: deps.fetch } : {}),
      ...(deps.confirmExport ? { confirmExport: deps.confirmExport } : {}),
    });
  }

  /** The device key's public half as the signing provider registers it: SEC1 compressed, hex. */
  async publicKeyHex(): Promise<string> {
    if (this._publicKeyHex) return this._publicKeyHex;
    const km = this.deps.keyManager;
    await km.init();
    // A key that did not persist would be a credential the next launch cannot
    // use; the login still proceeds, the warning is for the integrator.
    try {
      if ((await km.ensurePersisted?.()) === false) {
        this.deps.logger.warn(
          '[PollarClient] The co-signing device key could not be persisted; approvals will work until the page is reloaded.',
        );
      }
    } catch (err) {
      this.deps.logger.warn('[PollarClient] Co-signing device key persistence check failed', err);
    }
    this._publicKeyHex = compressedPublicKeyHex(await km.getPublicJwk());
    return this._publicKeyHex;
  }

  /** The `X-Stamp` value for a request body this device signs. */
  private async stamp(body: string): Promise<string> {
    const publicKey = await this.publicKeyHex();
    const raw = await this.deps.keyManager.sign(new TextEncoder().encode(body));
    return encodeStamp({ publicKey, scheme: SCHEME, signature: bytesToHex(rawSignatureToDer(raw)) });
  }

  /**
   * The requests waiting for the user, handed to the store as well. This read
   * votes on nothing: every request needs the user's vote, the wallet's own
   * setup included. Only the client's `'auto'` confirmation answers for the
   * user, for an account creation or a trustline the app pays for.
   */
  async pending(): Promise<CosignRequest[]> {
    // One read at a time: the provider and a modal both ask on mount (twice
    // each under React's strict mode).
    if (!this._pendingRead) {
      const read = this.readPending().finally(() => {
        if (this._pendingRead === read) this._pendingRead = null;
      });
      this._pendingRead = read;
    }
    return this._pendingRead;
  }

  private _pendingRead: Promise<CosignRequest[]> | null = null;

  private async readPending(): Promise<CosignRequest[]> {
    const { requests } = content(await this.deps.api.GET('/cosign/requests'), 'SDK_COSIGN_REQUEST_NOT_FOUND');
    for (const r of requests) this.deps.onRequest(r);
    return requests;
  }

  /** One request; `sync` asks sdk-api to re-read the activity from the signing provider first. */
  async get(id: string, options?: { sync?: boolean }): Promise<CosignRequest> {
    const { request } = content(
      await this.deps.api.GET('/cosign/requests/{id}', {
        params: { path: { id }, query: options?.sync ? { sync: '1' } : {} },
      }),
      'SDK_COSIGN_REQUEST_NOT_FOUND',
    );
    this.deps.onRequest(request);
    return request;
  }

  /** Close the request as rejected; once proposed, Pollar votes against the activity. Final. */
  async cancel(id: string): Promise<CosignRequest> {
    const { request } = content(
      await this.deps.api.POST('/cosign/requests/{id}/cancel', { params: { path: { id } } }),
      'SDK_COSIGN_REQUEST_NOT_FOUND',
    );
    // A read that left before this answer lists the request as pending: the next caller reads again.
    this._pendingRead = null;
    this.deps.onRequest(request);
    return request;
  }

  async devices(): Promise<CosignDevicesContent> {
    return content(await this.deps.api.GET('/cosign/devices'), 'SDK_COSIGN_DEVICE_NOT_ENROLLED');
  }

  /**
   * Stamp a signing request with the device key and hand it to sdk-api to
   * forward. The body is serialized once here; the stamp covers those exact
   * bytes, so nothing between the device and the signing provider can change them.
   * Private: a caller that could relay any body would have this device sign any
   * activity without the user; each public method builds the one body it is for.
   */
  private async relay(
    path: CosignRelayPath,
    body: Record<string, unknown>,
    options?: { requestId?: string; passkey?: boolean },
  ): Promise<CosignRelayContent> {
    const json = JSON.stringify(body);
    const passkeyStamp = options?.passkey ? await this.deps.passkeyStamp?.(json) : null;
    const stamp = passkeyStamp ?? (await this.stamp(json));
    const result = content(
      await this.deps.api.POST('/cosign/relay', {
        body: {
          path,
          body: json,
          stamp,
          ...(passkeyStamp ? { stampHeader: 'X-Stamp-WebAuthn' as const } : {}),
          ...(options?.requestId ? { requestId: options.requestId } : {}),
        },
        // A vote on a request runs the signing activity, Pollar's approver and, for an
        // intent that submits, the transaction itself: well over the 10s default.
        ...(options?.requestId ? { headers: { 'x-pollar-timeout-ms': String(REQUEST_VOTE_TIMEOUT_MS) } } : {}),
      }),
      'SDK_COSIGN_UPSTREAM_ERROR',
    );
    // A read that left before this vote lists the request as pending: the next caller reads again.
    if (options?.requestId) this._pendingRead = null;
    if (result.request) this.deps.onRequest(result.request);
    return result;
  }

  /** Forward a body another credential stamped (a passkey, an OTP session), unchanged. */
  private async relayStamped(
    path: CosignRelayPath,
    body: string,
    stamp: string,
    stampHeader: 'X-Stamp' | 'X-Stamp-WebAuthn',
  ): Promise<CosignRelayContent> {
    return content(
      await this.deps.api.POST('/cosign/relay', { body: { path, body, stamp, stampHeader } }),
      'SDK_COSIGN_UPSTREAM_ERROR',
    );
  }

  /**
   * Ask sdk-api to rebuild the request right before the vote. A transaction
   * embeds state that ages while the user decides: a Solana blockhash lasts
   * about a minute, a Stellar sequence or sponsor signature a few minutes. The
   * rebuilt payload comes back under the same request id, and it is that payload
   * the device then verifies and proposes. A request the client composed itself
   * (`refreshable: false`) is returned as is.
   */
  async refresh(target: CosignRequest | string): Promise<CosignRequest> {
    const id = typeof target === 'string' ? target : target.id;
    const res = await this.deps.api.POST('/cosign/requests/{id}/refresh', {
      params: { path: { id } },
      headers: { 'x-pollar-timeout-ms': String(REFRESH_TIMEOUT_MS) },
    });
    const request = content(res, 'SDK_COSIGN_REQUEST_NOT_FOUND').request;
    this.deps.onRequest(request);
    return request;
  }

  /**
   * {@link refresh} before a vote. A ramp step on Polygon is voted once its
   * network fee reached the wallet; sdk-api waits a few seconds for it, and
   * answers `SDK_COSIGN_GAS_PENDING` when it is still on its way at the end of
   * that wait. The refresh is asked again before that reaches the user.
   */
  private async refreshForVote(request: CosignRequest): Promise<CosignRequest> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.refresh(request);
      } catch (err) {
        if (!(err instanceof PollarApiError && err.code === 'SDK_COSIGN_GAS_PENDING') || attempt >= GAS_PENDING_ATTEMPTS)
          throw err;
      }
    }
  }

  /**
   * Check a request before proposing it: the unsigned payload it carries is
   * read here, never its summary, and must be what the request says it is.
   * The report carries the signing request built from the checked values, the
   * one {@link approve} submits. Anything else is a reason not to approve.
   */
  async verify(request: CosignRequest): Promise<CosignVerification> {
    const signed = (type: string, parameters: Record<string, unknown>) => ({
      type,
      timestampMs: String(Date.now()),
      organizationId: request.subOrgId,
      parameters,
    });

    if (request.kind === 'ACCOUNT') {
      const derivation = accountsOf(parseJson(request.unsignedPayload));
      if (!derivation) return { ok: false, reason: 'the account derivation payload is not readable' };
      const localHash = `${derivation.walletId}:${derivation.accounts.map((a) => ACCOUNT_FIELDS.map((k) => a[k]).join('|')).join(';')}`;
      return {
        ok: true,
        localHash,
        proposal: {
          path: '/public/v1/submit/create_wallet_accounts',
          body: signed('ACTIVITY_TYPE_CREATE_WALLET_ACCOUNTS', derivation),
        },
      };
    }

    if (request.kind === 'EVM_AUTHORIZATION') {
      // The wallet's EIP-7702 delegation: secp256k1 over the digest recomputed here, never over Pollar's word for it.
      if (request.network !== 'POLYGON') return { ok: false, reason: 'an EVM authorization for a chain that is not Polygon' };
      const check = checkEvmAuthorizationRequest(
        request.unsignedPayload,
        request.payloadHash,
        evmChainIdFor('POLYGON', this.deps.networkPassphrase()),
      );
      if (!check.ok) return { ok: false, reason: check.reason, ...(check.digest ? { localHash: check.digest } : {}) };
      return {
        ok: true,
        localHash: check.digest,
        proposal: {
          path: '/public/v1/submit/sign_raw_payload',
          body: signed('ACTIVITY_TYPE_SIGN_RAW_PAYLOAD_V2', {
            signWith: request.signWith,
            payload: check.digest,
            encoding: 'PAYLOAD_ENCODING_HEXADECIMAL',
            hashFunction: 'HASH_FUNCTION_NO_OP',
          }),
        },
      };
    }

    if (request.network === 'STELLAR') {
      // An AUTH_ENTRY payload is a Soroban authorization entry, signed the same
      // way as a transaction: ed25519 over the hash recomputed here.
      // A SEP53 payload is the message itself: the digest is recomputed here
      // with the SEP-53 prefix, so the request can never be a transaction hash.
      const what = request.kind === 'AUTH_ENTRY' ? 'auth entry' : request.kind === 'SEP53' ? 'message' : 'transaction';
      let localHash: string;
      try {
        localHash =
          request.kind === 'AUTH_ENTRY'
            ? await stellarAuthEntryHashHex(
                request.unsignedPayload,
                this.deps.networkPassphrase(),
                request.account ?? request.signWith,
              )
            : request.kind === 'SEP53'
              ? bytesToHex(await sha256(new TextEncoder().encode(`${SEP53_MESSAGE_PREFIX}${request.unsignedPayload}`)))
              : await stellarTransactionHashHex(request.unsignedPayload, this.deps.networkPassphrase());
      } catch (err) {
        return { ok: false, reason: `could not hash the ${what}: ${err instanceof Error ? err.message : String(err)}` };
      }
      if (localHash !== request.payloadHash.toLowerCase()) {
        return { ok: false, reason: `the ${what} does not hash to what Pollar asks to sign`, localHash };
      }
      // The hash only says the payload is the one hashed: a transaction is also read, and held to what the request
      // says it does. A sign-in, an auth entry and a message are what their kind says by construction.
      let partial = false;
      if (request.kind === 'TX') {
        const check = checkStellarTransaction(request);
        if (!check.ok) return { ok: false, reason: check.reason, localHash };
        partial = !check.exact;
      }
      return {
        ok: true,
        localHash,
        ...(partial && { partial }),
        proposal: {
          path: '/public/v1/submit/sign_raw_payload',
          body: signed('ACTIVITY_TYPE_SIGN_RAW_PAYLOAD_V2', {
            signWith: request.signWith,
            payload: localHash,
            encoding: 'PAYLOAD_ENCODING_HEXADECIMAL',
            // ed25519 signs the bytes as given.
            hashFunction: 'HASH_FUNCTION_NOT_APPLICABLE',
          }),
        },
      };
    }

    if (request.network === 'SOLANA') {
      // The payload is read, not only compared: a CCTP burn or a transfer, and
      // the one the request says it is.
      const check = checkSolanaRequest(request.unsignedPayload, {
        ...(request.operation ? { operation: request.operation } : {}),
        details: request.details,
        signWith: request.signWith,
      });
      if (!check.ok) return { ok: false, reason: check.reason };
      const localHash = request.unsignedPayload.toLowerCase();
      return {
        ok: true,
        localHash,
        ...(check.partial && { partial: true }),
        proposal: {
          path: '/public/v1/submit/sign_transaction',
          body: signed('ACTIVITY_TYPE_SIGN_TRANSACTION_V2', {
            signWith: request.signWith,
            unsignedTransaction: localHash,
            type: 'TRANSACTION_TYPE_SOLANA',
          }),
        },
      };
    }

    if (isEvmChain(request.network)) {
      // The payload is read here, not only compared: the call it makes must be
      // one the platform asks for, and the one the request says it is.
      const check = checkEvmRequest(
        request.unsignedPayload,
        request.details,
        request.network,
        this.deps.networkPassphrase(),
        request.signWith,
      );
      if (!check.ok) return { ok: false, reason: check.reason };
      const localHash = request.unsignedPayload.replace(/^0x/i, '').toLowerCase();
      return {
        ok: true,
        localHash,
        proposal: {
          path: '/public/v1/submit/sign_transaction',
          body: signed('ACTIVITY_TYPE_SIGN_TRANSACTION_V2', {
            signWith: request.signWith,
            unsignedTransaction: localHash,
            type: 'TRANSACTION_TYPE_ETHEREUM',
          }),
        },
      };
    }

    return { ok: false, reason: `verification for ${request.network} is not implemented yet` };
  }

  /**
   * Vote yes by proposing the activity: the device submits the signing request
   * {@link verify} built and Pollar's approver votes second. A failed
   * verification throws `SDK_COSIGN_VERIFICATION_FAILED` with the report, and
   * nothing is sent. Resolves with the request as it stands after both votes:
   * approved with the signature applied (and submitted, for intents that
   * submit), or still pending if the signing provider has not completed the activity yet.
   */
  async approve(target: CosignRequest | string): Promise<CosignRequest> {
    let request = typeof target === 'string' ? await this.get(target) : target;
    if (request.status !== 'PENDING') throw new PollarApiError('SDK_COSIGN_REQUEST_NOT_PENDING', { status: request.status });
    // Rebuild first, so the payload this device verifies and proposes is
    // seconds old; see {@link refresh} for what goes stale while the user decides.
    if (request.refreshable) request = await this.refreshForVote(request);
    if (request.status !== 'PENDING') return request;
    // Already proposed (by this device or another of the user's): only the
    // approver's vote is outstanding, and sdk-api reads it back from the signing provider.
    if (request.activityId) return this.get(request.id, { sync: true });
    const verification = await this.verify(request);
    if (!verification.ok) throw new PollarApiError('SDK_COSIGN_VERIFICATION_FAILED', { verification });
    let res: CosignRelayContent;
    try {
      res = await this.relay(verification.proposal.path, verification.proposal.body, {
        requestId: request.id,
        // The wallet's own setup moves nothing and takes the device's key, passkey or not.
        passkey: request.kind !== 'ACCOUNT' && !isWalletSetup(request),
      });
    } catch (err) {
      // Proposed in the meantime (this client's own setup pass, another tab):
      // the vote already happened, so its outcome is read back, not reported as a failure.
      if (err instanceof PollarApiError && err.code === 'SDK_COSIGN_REQUEST_NOT_PENDING') {
        return this.get(request.id, { sync: true });
      }
      throw err;
    }
    return res.request ?? (await this.get(request.id, { sync: true }));
  }

  /**
   * Read a proposed request back until the signing provider settles it. Still pending after
   * a few reads, it is returned as is; `get(id, { sync: true })` reads it later.
   */
  async settle(request: CosignRequest): Promise<CosignRequest> {
    let current = request;
    for (let i = 0; i < 10 && current.status === 'PENDING'; i++) {
      await new Promise((r) => setTimeout(r, 500));
      current = await this.get(current.id, { sync: true });
    }
    return current;
  }

  /**
   * Vote no. Final: a rejected request can never be approved. The request is
   * read first, from the signing provider: a copy the caller holds can be stale
   * (a vote that completed while its call timed out), and so can sdk-api's until
   * it reads the activity. Only a request still pending is cancelled.
   */
  async reject(target: CosignRequest | string): Promise<CosignRequest> {
    const request = await this.get(typeof target === 'string' ? target : target.id, { sync: true });
    if (request.status !== 'PENDING') throw new PollarApiError('SDK_COSIGN_REQUEST_NOT_PENDING', { status: request.status });
    return this.cancel(request.id);
  }

  /** Whether the user's custodial Stellar wallet has to move to a co-signed or self-custody wallet, and where the move stands. */
  async custodyMigration(): Promise<CustodyMigrationState> {
    return content(await this.deps.api.GET('/cosign/custody/migration'), 'SDK_COSIGN_UPSTREAM_ERROR');
  }

  /**
   * Move one of the user's custodial wallets to a co-signed or self-custody wallet with this device as the
   * sub-org's first credential. Stellar keeps its address and the key Pollar
   * held stops counting; Solana and Polygon move every token and the native
   * balance to the user's account at the signing provider on that chain, a new address. When
   * that account has to be derived first, its request is voted here as wallet
   * setup and the move runs again. `custody` is the user's pick when the app
   * leaves it to them. Like any new co-signed or self-custody wallet, the quorum is read back
   * afterwards, and the wallet needs a recovery method before it signs.
   *
   * Throws `SDK_CUSTODY_MIGRATION_BLOCKED`, with `body.reasons`, while something
   * still points at the old wallet (an open ramp order, a transaction in flight).
   */
  async migrateWallet(custody?: CosignCustody, options?: { chain?: CustodyMigrationChain }): Promise<CustodyMigrationState> {
    const devicePublicKey = await this.publicKeyHex();
    const chain = options?.chain ?? 'STELLAR';
    let state: CustodyMigrationState | undefined;
    for (let round = 0; round < 6; round++) {
      state = content(
        await this.deps.api.POST('/cosign/custody/migration', {
          body: { devicePublicKey, chain, ...(custody ? { custody } : {}) },
          headers: { 'x-pollar-timeout-ms': String(MIGRATION_TIMEOUT_MS) },
        }),
        'SDK_COSIGN_UPSTREAM_ERROR',
      );
      if (!state.awaitingAccount) break;
      // Deriving the account is wallet setup: the pending read hands its request to the store, where the user votes it.
      await this.pending();
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    if (!state || state.awaitingAccount) {
      throw new PollarApiError('SDK_COSIGN_UPSTREAM_ERROR', { reason: `the ${chain} account to move to was not derived` });
    }
    await this.inspectQuorum().catch((err: unknown) =>
      this.deps.logger.warn('[PollarClient] could not read the quorum of the moved wallet', err),
    );
    return state;
  }

  /**
   * Move every wallet that still has to, Stellar first: the sub-org it creates
   * is the one the other chains reuse.
   */
  async migrateWallets(custody?: CosignCustody): Promise<CustodyMigrationState> {
    let state = await this.custodyMigration();
    for (const chain of ['STELLAR', 'SOLANA', 'POLYGON'] as const) {
      if (!state.wallets.some((w) => w.chain === chain && w.required)) continue;
      state = await this.migrateWallet(custody, { chain });
    }
    return state;
  }

  /**
   * Whether this device's key is one of the user's devices, the only keys that
   * can vote on a request. Each browser origin and each app install holds its
   * own key, so the same user on another site or device starts out not
   * enrolled until an enrolled device, a passkey or the email adds it.
   */
  async isDeviceEnrolled(): Promise<boolean> {
    return this.isEnrolledIn((await this.devices()).devices);
  }

  private async isEnrolledIn(devices: CosignDevicesContent['devices']): Promise<boolean> {
    const own = (await this.publicKeyHex()).toLowerCase();
    return devices.some((d) => d.publicKey.toLowerCase() === own);
  }

  /**
   * Read the sub-organization back with the device key and report whether it
   * is the quorum the wallet's custody promises: two root users at threshold 2
   * (co-signed) or the user alone at threshold 1 (self-custody), with this
   * device among the user's credentials. Run once after the wallet is created,
   * before the first deposit. A device that is not enrolled reports
   * `code: 'DEVICE_NOT_ENROLLED'` without reading the signing provider.
   */
  async inspectQuorum(options?: { report?: boolean }): Promise<CosignQuorumReport> {
    const report = await this.readQuorum();
    // Recorded server-side as VERIFIED or BROKEN so the admin panel and the
    // reconcile see what the device saw; the server never overrides the device.
    if (options?.report !== false && !('reason' in report && report.threshold === undefined)) {
      await this.deps.api
        .POST('/cosign/quorum/verify', {
          body: {
            ok: report.ok,
            threshold: report.threshold ?? 0,
            rootUsers: report.rootUsers ?? 0,
            deviceRegistered: report.deviceRegistered ?? false,
            ...(report.ok ? {} : { reason: report.reason }),
          },
        })
        .catch((err: unknown) => this.deps.logger.warn('[PollarClient] could not record the quorum verification', err));
    }
    return report;
  }

  /**
   * Revoke one of the user's enrolled devices: the device's own vote removes
   * that API key from the user's identity at the signing provider (P1 lets it act alone), and
   * sdk-api records the revocation when the signing provider confirms it. Revoking the key
   * this device signs with locks this device out, so it is refused unless the
   * caller says so.
   */
  async revokeDevice(deviceId: string, options?: { force?: boolean }): Promise<CosignDevicesContent> {
    const current = await this.devices();
    const device = current.devices.find((d) => d.id === deviceId);
    if (!device) throw new PollarApiError('SDK_COSIGN_DEVICE_NOT_ENROLLED', { deviceId });
    if (!device.tkApiKeyId || !current.subOrgId || !current.endUserId) {
      throw new PollarApiError('SDK_COSIGN_DEVICE_NOT_ENROLLED', { deviceId, reason: 'no signing key id recorded' });
    }
    if (device.publicKey.toLowerCase() === (await this.publicKeyHex()).toLowerCase() && !options?.force) {
      throw new PollarApiError('SDK_COSIGN_DEVICE_NOT_ENROLLED', {
        deviceId,
        reason: 'this is the current device; pass force',
      });
    }
    const res = await this.relay('/public/v1/submit/delete_api_keys', {
      type: 'ACTIVITY_TYPE_DELETE_API_KEYS',
      timestampMs: String(Date.now()),
      organizationId: current.subOrgId,
      parameters: { userId: current.endUserId, apiKeyIds: [device.tkApiKeyId] },
    });
    if (res.status !== 200) throw new PollarApiError('SDK_COSIGN_UPSTREAM_ERROR', { status: res.status, body: res.body });
    return this.devices();
  }

  /**
   * Move the user's wallet to `to`: co-signed (Pollar's approver votes on every
   * signature) or self-custody (only this device signs). Each step is a signing
   * activity this device stamps after checking it keeps the wallet the user's
   * ({@link checkCustodySwitchStep}); sdk-api forwards it only when it is
   * exactly the next step, and Pollar votes only on lowering a 2-of-2 quorum.
   * A switch that stops halfway resumes where it is on the next call. Resolves
   * with the quorum as this device reads it once the switch is done.
   *
   * Throws {@link PollarApiError}: `SDK_COSIGN_CUSTODY_SWITCH_NOT_ALLOWED` for an
   * app that does not let its users choose, `SDK_COSIGN_CUSTODY_SWITCH_PENDING`
   * while a co-sign request waits, `SDK_COSIGN_VERIFICATION_FAILED` when a step
   * fails the device's check (nothing is stamped).
   */
  async switchCustody(to: CosignCustody): Promise<CosignQuorumReport> {
    let state = content(
      await this.deps.api.POST('/cosign/custody/next', { body: { to } }),
      'SDK_COSIGN_CUSTODY_SWITCH_NOT_ALLOWED',
    );
    for (let round = 0; round < 8; round++) {
      if (state.done) return this.inspectQuorum();
      if (!state.step) throw new PollarApiError('SDK_COSIGN_UPSTREAM_ERROR', { reason: 'no step and not done' });
      const step: CustodySwitchStep = state.step;
      const check = checkCustodySwitchStep(step, to, state.endUserId);
      if (!check.ok) throw new PollarApiError('SDK_COSIGN_VERIFICATION_FAILED', { verification: check, step });
      const body = JSON.stringify({
        type: step.type,
        timestampMs: String(Date.now()),
        organizationId: state.subOrgId,
        parameters: step.parameters,
      });
      const stamp = await this.stamp(body);
      const result = content(
        await this.deps.api.POST('/cosign/custody/step', { body: { to, path: state.step.path, body, stamp } }),
        'SDK_COSIGN_UPSTREAM_ERROR',
      );
      const activity = isRecord(result.body) && isRecord(result.body.activity) ? result.body.activity : undefined;
      if (stringField(activity, 'status') !== 'ACTIVITY_STATUS_COMPLETED') {
        throw new PollarApiError('SDK_COSIGN_UPSTREAM_ERROR', { status: result.status, body: result.body });
      }
      // The answer already carries where the switch stands after this step.
      state = result.next;
    }
    throw new PollarApiError('SDK_COSIGN_UPSTREAM_ERROR', { reason: 'the custody switch did not converge' });
  }

  private async readQuorum(): Promise<CosignQuorumReport> {
    const { subOrgId, endUserId, custody, devices } = await this.devices();
    if (!subOrgId || !custody) return { ok: false, reason: 'this user has no co-signed wallet' };
    // The relay forwards only an enrolled device's stamp, so a device that is
    // not enrolled cannot read the quorum. No threshold in the report keeps
    // inspectQuorum from recording the sub-org as BROKEN over it.
    if (!(await this.isEnrolledIn(devices))) {
      return {
        ok: false,
        code: 'DEVICE_NOT_ENROLLED',
        reason: 'this device is not one of the wallet devices',
        custody,
        deviceRegistered: false,
      };
    }
    // What the sub-org must look like for this custody: the root users and the
    // threshold are what make the wallet the user's.
    const expected = custody === 'SELF_CUSTODY' ? { threshold: 1, rootUsers: 1 } : { threshold: 2, rootUsers: 2 };
    const res = await this.relay('/public/v1/query/get_organization', { organizationId: subOrgId });
    const data = isRecord(res.body) ? res.body.organizationData : undefined;
    if (!isRecord(data)) return { ok: false, reason: `the signing provider answered ${res.status} without organization data` };
    const quorum = isRecord(data.rootQuorum) ? data.rootQuorum : {};
    const threshold = typeof quorum.threshold === 'number' ? quorum.threshold : 0;
    const rootUserIds: unknown[] = Array.isArray(quorum.userIds) ? quorum.userIds : [];
    const rootUsers = rootUserIds.length;
    const devicePublicKey = (await this.publicKeyHex()).toLowerCase();
    const users: unknown[] = Array.isArray(data.users) ? data.users : [];
    // The key counts only on the user's own identity, and only while that identity is a root user: a key on any
    // other user of the sub-org votes for nobody.
    const deviceRegistered =
      !!endUserId &&
      rootUserIds.includes(endUserId) &&
      users.some((user) => {
        if (stringField(user, 'userId') !== endUserId) return false;
        const keys: unknown[] = isRecord(user) && Array.isArray(user.apiKeys) ? user.apiKeys : [];
        return keys.some(
          (key) =>
            (stringField(isRecord(key) ? key.credential : undefined, 'publicKey') ?? '').toLowerCase() === devicePublicKey,
        );
      });
    const ok = threshold === expected.threshold && rootUsers === expected.rootUsers && deviceRegistered;
    return ok
      ? { ok: true, custody, threshold, rootUsers, deviceRegistered }
      : {
          ok: false,
          reason: deviceRegistered
            ? `the sub-organization is not the expected ${expected.threshold}-of-${expected.rootUsers} quorum`
            : "this device's key is not a credential of the wallet's root user",
          custody,
          threshold,
          rootUsers,
          deviceRegistered,
        };
  }
}
