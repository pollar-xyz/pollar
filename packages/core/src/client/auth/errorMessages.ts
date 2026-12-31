import { AUTH_ERROR_CODES, type AuthErrorCode } from '../../types';
import { stringField } from '../../api/error-fields';
import type { PollarLanguage } from '../../lib/language';
import { appUnavailableMessage } from '../../lib/tx-error-messages';

/**
 * Maps a backend error `code` (the `ErrorCode` enum returned by sdk-api /
 * wallet-service in `{ code, success: false }`) to a user-facing message and
 * the SDK's coarse `AuthErrorCode` bucket.
 *
 * The backend stays code-only by design - this catalog turns the codes a login
 * or a wallet call can answer into human-readable text, in each language the
 * modals show (`lib/tx-error-messages.ts` holds the text of a failed send). Consumers that need another language can switch on `state.errorCode`
 * (the bucket) or the raw `code` instead of the message string.
 */
interface ResolvedAuthError {
  message: string;
  errorCode: AuthErrorCode;
}

interface CatalogEntry {
  message: Record<PollarLanguage, string>;
  /** Absent for a code any flow can hit: the failure keeps the bucket of the flow it happened in. */
  errorCode?: AuthErrorCode;
}

const appUnavailable = (language: PollarLanguage) => appUnavailableMessage({ code: 'SDK_CREDITS_INSUFFICIENT' }, language)!;

const CATALOG: Record<string, CatalogEntry> = {
  RATE_LIMITED: {
    message: {
      en: 'Too many attempts from this connection right now. Wait a minute and try again.',
      es: 'Hay demasiados intentos desde esta conexión en este momento. Espera un minuto e intenta de nuevo.',
      pt: 'Há tentativas demais desta conexão neste momento. Aguarde um minuto e tente novamente.',
    },
  },

  // -- The emailed sign-in code ------------------------------------------------
  INVALID_EMAIL_CODE: {
    message: {
      en: "That code isn't right. Check it and try again.",
      es: 'Ese código no es correcto. Revísalo e intenta de nuevo.',
      pt: 'Esse código não está certo. Confira e tente novamente.',
    },
    errorCode: AUTH_ERROR_CODES.EMAIL_CODE_INVALID,
  },
  EMAIL_CODE_EXPIRED: {
    message: {
      en: 'This code expired. Go back and request a new one.',
      es: 'Este código venció. Vuelve y pide uno nuevo.',
      pt: 'Este código expirou. Volte e peça um novo.',
    },
    errorCode: AUTH_ERROR_CODES.EMAIL_CODE_EXPIRED,
  },
  // Too many wrong codes: the server refuses every code for this address for a while.
  EMAIL_CODE_LOCKED: {
    message: {
      en: 'Too many wrong codes. Wait 15 minutes and try again.',
      es: 'Demasiados códigos incorrectos. Espera 15 minutos e intenta de nuevo.',
      pt: 'Muitos códigos incorretos. Aguarde 15 minutos e tente novamente.',
    },
    errorCode: AUTH_ERROR_CODES.EMAIL_VERIFY_FAILED,
  },

  // -- Email sign-in refused by the app ---------------------------------------
  EMAIL_DISPOSABLE_NOT_ALLOWED: {
    message: {
      en: "This app doesn't accept temporary email addresses. Use a permanent email or another sign-in method.",
      es: 'Esta app no acepta correos temporales. Usa un correo permanente u otro método de inicio de sesión.',
      pt: 'Este app não aceita e-mails temporários. Use um e-mail permanente ou outro método de login.',
    },
    errorCode: AUTH_ERROR_CODES.EMAIL_NOT_ALLOWED,
  },
  EMAIL_BLOCKED: {
    message: {
      en: "This email can't be used to sign in to this app. Use another email or another sign-in method.",
      es: 'Este correo no puede usarse para iniciar sesión en esta app. Usa otro correo u otro método de inicio de sesión.',
      pt: 'Este e-mail não pode ser usado para entrar neste app. Use outro e-mail ou outro método de login.',
    },
    errorCode: AUTH_ERROR_CODES.EMAIL_NOT_ALLOWED,
  },
  // -- Smart-account deploy / sponsor wallet ----------------------------------
  SPONSOR_NOT_FUNDED: {
    message: {
      en: "This app can't create your wallet yet — its sponsor account isn't funded. Please contact the app's developer.",
      es: 'Esta app todavía no puede crear tu billetera: su cuenta patrocinadora no tiene fondos. Contacta al desarrollador de la app.',
      pt: 'Este app ainda não pode criar sua carteira: a conta patrocinadora dele não tem fundos. Fale com o desenvolvedor do app.',
    },
    errorCode: AUTH_ERROR_CODES.PASSKEY_FAILED,
  },
  APP_WALLET_NOT_FOUND: {
    message: {
      en: "This app isn't fully set up to create wallets yet. Please contact the app's developer.",
      es: 'Esta app todavía no está configurada para crear billeteras. Contacta al desarrollador de la app.',
      pt: 'Este app ainda não está configurado para criar carteiras. Fale com o desenvolvedor do app.',
    },
    errorCode: AUTH_ERROR_CODES.PASSKEY_FAILED,
  },
  WALLET_NOT_FOUND: {
    message: {
      en: "This app isn't fully set up to create wallets yet. Please contact the app's developer.",
      es: 'Esta app todavía no está configurada para crear billeteras. Contacta al desarrollador de la app.',
      pt: 'Este app ainda não está configurado para criar carteiras. Fale com o desenvolvedor do app.',
    },
    errorCode: AUTH_ERROR_CODES.PASSKEY_FAILED,
  },
  PASSKEY_DEPLOY_FAILED: {
    message: {
      en: "We couldn't finish creating your wallet. Please try again in a moment.",
      es: 'No pudimos terminar de crear tu billetera. Intenta de nuevo en un momento.',
      pt: 'Não conseguimos terminar de criar sua carteira. Tente novamente em instantes.',
    },
    errorCode: AUTH_ERROR_CODES.PASSKEY_FAILED,
  },

  // -- The app's Pollar credits --------------------------------------------------
  // The app ran out of credits for what this action costs Pollar (HTTP 402). The
  // end user can do nothing about it: only the app can top up.
  SDK_CREDITS_INSUFFICIENT: {
    message: { en: appUnavailable('en'), es: appUnavailable('es'), pt: appUnavailable('pt') },
    errorCode: AUTH_ERROR_CODES.AUTH_FAILED,
  },
  // The app has an overdue Pollar bill (HTTP 402); the same for the end user.
  SDK_BILLING_OVERDUE: {
    message: { en: appUnavailable('en'), es: appUnavailable('es'), pt: appUnavailable('pt') },
    errorCode: AUTH_ERROR_CODES.AUTH_FAILED,
  },

  // -- Passkey ceremony and sign-in methods ------------------------------------
  SDK_PASSKEY_SIGNING_ENFORCED: {
    message: {
      en: 'This app requires a passkey to sign, so it stays on.',
      es: 'Esta app exige una passkey para firmar, así que sigue activa.',
      pt: 'Este app exige uma passkey para assinar, então ela continua ativa.',
    },
    errorCode: AUTH_ERROR_CODES.AUTH_FAILED,
  },
  SDK_SMART_WALLET_RETIRED: {
    message: {
      en: 'Smart wallets are no longer available. Sign in another way.',
      es: 'Las smart wallets ya no están disponibles. Entra de otra forma.',
      pt: 'As smart wallets não estão mais disponíveis. Entre de outra forma.',
    },
    errorCode: AUTH_ERROR_CODES.PASSKEY_FAILED,
  },
  SDK_IDENTITY_IN_USE: {
    message: {
      en: 'That sign-in method already belongs to another account.',
      es: 'Ese método de acceso ya pertenece a otra cuenta.',
      pt: 'Esse método de acesso já pertence a outra conta.',
    },
    errorCode: AUTH_ERROR_CODES.AUTH_FAILED,
  },
  SDK_IDENTITY_ALREADY_LINKED: {
    message: {
      en: 'Your account already has a method of that kind.',
      es: 'Tu cuenta ya tiene un método de ese tipo.',
      pt: 'Sua conta já tem um método desse tipo.',
    },
    errorCode: AUTH_ERROR_CODES.AUTH_FAILED,
  },
  SDK_IDENTITY_LINK_UNSUPPORTED: {
    message: {
      en: "This account can't have other sign-in methods.",
      es: 'Esta cuenta no puede tener otros métodos de acceso.',
      pt: 'Esta conta não pode ter outros métodos de acesso.',
    },
    errorCode: AUTH_ERROR_CODES.AUTH_FAILED,
  },
  SDK_LAST_SIGN_IN_METHOD: {
    message: {
      en: "You can't remove your only way to sign in.",
      es: 'No puedes quitar tu única forma de entrar.',
      pt: 'Você não pode remover sua única forma de entrar.',
    },
    errorCode: AUTH_ERROR_CODES.AUTH_FAILED,
  },
  PASSKEY_ALREADY_REGISTERED: {
    message: {
      en: 'A passkey is already registered for this account. Try signing in instead.',
      es: 'Ya hay una passkey registrada para esta cuenta. Intenta iniciar sesión.',
      pt: 'Já existe uma passkey registrada para esta conta. Tente entrar.',
    },
    errorCode: AUTH_ERROR_CODES.PASSKEY_FAILED,
  },
  PASSKEY_UNKNOWN_CREDENTIAL: {
    message: {
      en: "We don't recognize this passkey. Try creating a new one.",
      es: 'No reconocemos esta passkey. Intenta crear una nueva.',
      pt: 'Não reconhecemos esta passkey. Tente criar uma nova.',
    },
    errorCode: AUTH_ERROR_CODES.PASSKEY_FAILED,
  },
  PASSKEY_VERIFICATION_FAILED: {
    message: {
      en: "We couldn't verify your passkey. Please try again.",
      es: 'No pudimos verificar tu passkey. Intenta de nuevo.',
      pt: 'Não conseguimos verificar sua passkey. Tente novamente.',
    },
    errorCode: AUTH_ERROR_CODES.PASSKEY_FAILED,
  },
  PASSKEY_CHALLENGE_MISSING: {
    message: {
      en: 'Your passkey session expired. Please start again.',
      es: 'Tu sesión de passkey venció. Empieza de nuevo.',
      pt: 'Sua sessão de passkey expirou. Comece de novo.',
    },
    errorCode: AUTH_ERROR_CODES.PASSKEY_FAILED,
  },

  // -- On-chain transaction failures (surfaced during deploy/transfer) ---------
  // These map to the TX_FAILED bucket (not PASSKEY_FAILED) - the precise reason
  // is the entry key itself, surfaced as the raw `code` on the tx outcome.
  TX_INSUFFICIENT_BALANCE: {
    message: {
      en: 'Insufficient balance to complete this transaction.',
      es: 'No tienes saldo suficiente para completar esta transacción.',
      pt: 'Você não tem saldo suficiente para concluir esta transação.',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },
  TX_INSUFFICIENT_FEE: {
    message: {
      en: 'The network fee was too low for the network right now. Please try again.',
      es: 'La comisión fue demasiado baja para la red en este momento. Intenta de nuevo.',
      pt: 'A taxa ficou baixa demais para a rede neste momento. Tente novamente.',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },
  TX_FEE_LIMIT_EXCEEDED: {
    message: {
      en: 'The transaction fee is above the allowed limit. Please try again.',
      es: 'La comisión de la transacción supera el límite permitido. Intenta de nuevo.',
      pt: 'A taxa da transação está acima do limite permitido. Tente novamente.',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },
  TX_CONTRACT_FAILED: {
    message: {
      en: 'The contract rejected this operation. Check the operation is allowed right now and try again.',
      es: 'El contrato rechazó esta operación. Revisa que la operación esté permitida en este momento e intenta de nuevo.',
      pt: 'O contrato recusou esta operação. Verifique se a operação é permitida neste momento e tente novamente.',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },
  TX_DESTINATION_NOT_FOUND: {
    message: {
      en: "The destination account doesn't exist on the network yet.",
      es: 'La cuenta de destino todavía no existe en la red.',
      pt: 'A conta de destino ainda não existe na rede.',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },
  TX_NO_TRUSTLINE: {
    message: {
      en: "The destination can't receive this asset yet (no trustline).",
      es: 'El destino todavía no puede recibir este activo (no tiene trustline).',
      pt: 'O destino ainda não pode receber este ativo (não tem trustline).',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },
  TX_BAD_SEQUENCE: {
    message: {
      en: 'Something went out of sync. Please try again.',
      es: 'Algo se desincronizó. Intenta de nuevo.',
      pt: 'Algo saiu de sincronia. Tente novamente.',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },

  // -- Earn and swaps on other chains ------------------------------------------
  SDK_EARN_WALLET_UNSUPPORTED: {
    message: {
      en: 'Earn on this network is not available for this wallet yet.',
      es: 'Rendimientos en esta red todavía no está disponible para esta billetera.',
      pt: 'Rendimentos nesta rede ainda não está disponível para esta carteira.',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },
  SDK_EARN_ACTION_UNAVAILABLE: {
    message: {
      en: 'This opportunity does not take that operation right now.',
      es: 'Esta oportunidad no acepta esa operación en este momento.',
      pt: 'Esta oportunidade não aceita essa operação no momento.',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },
  SDK_EARN_AMOUNT_INVALID: {
    message: {
      en: 'This amount cannot be used here. Check it, and that the wallet holds SOL for the network fee.',
      es: 'Este monto no se puede usar aquí. Revísalo, y que la billetera tenga SOL para la comisión de red.',
      pt: 'Este valor não pode ser usado aqui. Confira-o, e que a carteira tenha SOL para a taxa de rede.',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },
  SDK_EARN_BUILD_ERROR: {
    message: {
      en: 'This operation cannot be done right now. Try again in a moment.',
      es: 'Esta operación no se puede hacer en este momento. Intenta de nuevo en un momento.',
      pt: 'Esta operação não pode ser feita agora. Tente novamente em instantes.',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },
  SDK_SWAP_NO_ROUTE: {
    message: {
      en: 'There is no route for this swap right now. Try another amount or asset.',
      es: 'No hay una ruta para este intercambio en este momento. Prueba con otro monto o activo.',
      pt: 'Não há rota para esta troca no momento. Tente outro valor ou ativo.',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },
  SDK_SWAP_SIGNER_UNSUPPORTED: {
    message: {
      en: 'This route is not available for this wallet. Choose another route.',
      es: 'Esta ruta no está disponible para esta billetera. Elige otra ruta.',
      pt: 'Esta rota não está disponível para esta carteira. Escolha outra rota.',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },
  SDK_SWAP_ROUTE_REFUSED: {
    message: {
      en: 'This route could not be verified, so nothing was signed. Try another amount or route.',
      es: 'No se pudo verificar esta ruta, así que no se firmó nada. Prueba con otro monto o ruta.',
      pt: 'Não foi possível verificar esta rota, então nada foi assinado. Tente outro valor ou rota.',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },
  SDK_SWAP_QUOTE_EXPIRED: {
    message: {
      en: 'The price expired. Get a new quote and try again.',
      es: 'El precio venció. Pide una nueva cotización e intenta de nuevo.',
      pt: 'O preço expirou. Peça uma nova cotação e tente novamente.',
    },
    errorCode: AUTH_ERROR_CODES.TX_FAILED,
  },
};

/**
 * Resolves a backend error `code` to a friendly message + bucket. Falls back to
 * the supplied default message when the code is unknown or absent. The bucket is
 * the entry's own, else `flowErrorCode`, else the code's domain prefix
 * (`TX_`/`SDK_TX_` -> `TX_FAILED`, else `PASSKEY_FAILED`).
 */
export function resolveAuthError(
  code: string | undefined,
  fallbackMessage: string,
  language: PollarLanguage = 'en',
  flowErrorCode?: AuthErrorCode,
): ResolvedAuthError {
  const entry = code ? CATALOG[code] : undefined;
  // Bucket an UNKNOWN code by its domain prefix so a transaction code isn't
  // mislabeled as a passkey failure.
  const errorCode =
    flowErrorCode ??
    (code && (code.startsWith('TX_') || code.startsWith('SDK_TX_'))
      ? AUTH_ERROR_CODES.TX_FAILED
      : AUTH_ERROR_CODES.PASSKEY_FAILED);
  if (entry) return { message: entry.message[language], errorCode: entry.errorCode ?? errorCode };
  return { message: fallbackMessage, errorCode };
}

/** The catalog's text for a backend error `code`, so a modal can show it in its own language; null for an unknown code. */
export function authErrorMessage(code: string | undefined, language: PollarLanguage): string | null {
  return (code && CATALOG[code]?.message[language]) || null;
}

/**
 * What a failed login says when the backend named no reason the catalog knows,
 * by the bucket the flow put it in. The flows write their own message in
 * English only; this is the same failure for a modal in another language.
 */
const BUCKET_MESSAGES: Record<AuthErrorCode, { es: string; pt: string }> = {
  SESSION_CREATE_FAILED: {
    es: 'No pudimos iniciar el inicio de sesión. Intenta de nuevo.',
    pt: 'Não conseguimos iniciar o login. Tente novamente.',
  },
  SESSION_EXPIRED: {
    es: 'El inicio de sesión venció. Intenta de nuevo.',
    pt: 'O login expirou. Tente novamente.',
  },
  SESSION_INVALID: {
    es: 'El inicio de sesión ya no es válido. Intenta de nuevo.',
    pt: 'O login não é mais válido. Tente novamente.',
  },
  LOGIN_TIMEOUT: {
    es: 'El inicio de sesión tardó demasiado. Intenta de nuevo.',
    pt: 'O login demorou demais. Tente novamente.',
  },
  EMAIL_SEND_FAILED: {
    es: 'No pudimos enviar el código. Intenta de nuevo.',
    pt: 'Não conseguimos enviar o código. Tente novamente.',
  },
  EMAIL_NOT_ALLOWED: {
    es: 'Este correo no puede usarse para iniciar sesión en esta app.',
    pt: 'Este e-mail não pode ser usado para entrar neste app.',
  },
  EMAIL_VERIFY_FAILED: {
    es: 'No pudimos verificar el código. Intenta de nuevo.',
    pt: 'Não conseguimos verificar o código. Tente novamente.',
  },
  EMAIL_CODE_EXPIRED: {
    es: 'Este código venció. Vuelve y pide uno nuevo.',
    pt: 'Este código expirou. Volte e peça um novo.',
  },
  EMAIL_CODE_INVALID: {
    es: 'Ese código no es correcto. Revísalo e intenta de nuevo.',
    pt: 'Esse código não está certo. Confira e tente novamente.',
  },
  AUTH_FAILED: {
    es: 'No pudimos iniciar tu sesión. Intenta de nuevo.',
    pt: 'Não conseguimos fazer seu login. Tente novamente.',
  },
  WALLET_CONNECT_FAILED: {
    es: 'No pudimos conectar con la billetera. Intenta de nuevo.',
    pt: 'Não conseguimos conectar com a carteira. Tente novamente.',
  },
  WALLET_AUTH_FAILED: {
    es: 'No pudimos verificar la billetera. Intenta de nuevo.',
    pt: 'Não conseguimos verificar a carteira. Tente novamente.',
  },
  WALLET_RESOLVER_TIMEOUT: {
    es: 'La billetera tardó demasiado en responder. Intenta de nuevo.',
    pt: 'A carteira demorou demais para responder. Tente novamente.',
  },
  EXTERNAL_AUTH_FAILED: {
    es: 'No pudimos iniciar tu sesión con este método. Intenta de nuevo.',
    pt: 'Não conseguimos fazer seu login com este método. Tente novamente.',
  },
  PASSKEY_FAILED: {
    es: 'No pudimos usar tu passkey. Intenta de nuevo.',
    pt: 'Não conseguimos usar sua passkey. Tente novamente.',
  },
  TX_FAILED: {
    es: 'No se pudo completar la transacción. Intenta de nuevo.',
    pt: 'Não foi possível concluir a transação. Tente novamente.',
  },
  UNEXPECTED_ERROR: {
    es: 'Algo salió mal. Intenta de nuevo.',
    pt: 'Algo deu errado. Tente novamente.',
  },
};

/**
 * The text of an auth `error` state in a modal's language: the catalog's text
 * for the backend `code` when it has one; else the flow's own message in
 * English, and the general text of its `errorCode` in the other languages.
 */
export function authStateErrorMessage(
  state: { message: string; errorCode: AuthErrorCode; code?: string | undefined },
  language: PollarLanguage,
): string {
  const named = authErrorMessage(state.code, language);
  if (named) return named;
  return language === 'en' ? state.message : (BUCKET_MESSAGES[state.errorCode]?.[language] ?? state.message);
}

/**
 * Extracts the backend error `code` from an openapi-fetch result. On a non-2xx
 * response the body lands in `error`; some endpoints also return a code in a
 * 200 `data` body with `success: false`.
 */
export function extractErrorCode(error: unknown, data: unknown): string | undefined {
  return stringField(error, 'code') ?? stringField(data, 'code');
}
