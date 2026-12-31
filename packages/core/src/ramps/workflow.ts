import { assertRampChain } from './chains';
import type { PollarLanguage } from '../lib/language';
import { serverNow } from '../lib/server-clock';
import type {
  PollarSupportContact,
  RampChain,
  RampFailure,
  RampField,
  RampFiat,
  RampOrder,
  RampOrderLeg,
  RampOrderLegStep,
  RampPendingAction,
  RampQuote,
  RampQuoteLimit,
  RampQuoteRejection,
  RampQuoteRequest,
  RampQuoteRequirement,
  RampRoute,
  RampScannable,
  RampSignatureAction,
  RampWalletSetupChain,
} from '../types';

/**
 * The integration must validate the payload, required account and network before
 * signing. Reject invalid requests or cancellation; return the signed payload
 * without broadcasting. Core treats the chain's payload encoding as opaque.
 */
export type RampSigningHandler = (action: RampSignatureAction) => Promise<string>;
export class RampSigningRegistry {
  private readonly handlers = new Map<string, RampSigningHandler>();
  register(chain: RampChain, encoding: string, handler: RampSigningHandler) {
    assertRampChain(chain);
    const key = JSON.stringify([chain, encoding]);
    if (this.handlers.has(key)) throw new Error('Ramp signing handler already registered');
    this.handlers.set(key, handler);
    return () => {
      if (this.handlers.get(key) === handler) this.handlers.delete(key);
    };
  }
  resolve(chain: RampChain, encoding: string) {
    assertRampChain(chain);
    return this.handlers.get(JSON.stringify([chain, encoding]));
  }
}

export function safeRampUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** The countries the routes reach, each with the fiat currencies and rails offered there. */
export function rampCountries(routes: RampRoute[]): Array<{ country: string; fiats: RampFiat[] }> {
  const byCountry = new Map<string, RampFiat[]>();
  for (const { fiat } of routes) {
    const fiats = byCountry.get(fiat.country) ?? [];
    if (!fiats.some((known) => known.currency === fiat.currency && known.rail === fiat.rail)) fiats.push(fiat);
    byCountry.set(fiat.country, fiats);
  }
  return [...byCountry].map(([country, fiats]) => ({ country, fiats }));
}

const RAIL_LABEL: Record<'en' | 'es' | 'pt', Record<string, string>> = {
  en: { BANK_TRANSFER: 'Bank transfer', CASH: 'Cash', CARD: 'Card', HOSTED: 'Chosen at the provider' },
  es: { BANK_TRANSFER: 'Transferencia bancaria', CASH: 'Efectivo', CARD: 'Tarjeta', HOSTED: 'Se elige en el proveedor' },
  pt: { BANK_TRANSFER: 'Transferência bancária', CASH: 'Dinheiro', CARD: 'Cartão', HOSTED: 'Escolhido no provedor' },
};
const HOSTED_AT = { en: 'Chosen at', es: 'Se elige en', pt: 'Escolhido no' } as const;

/**
 * A rail as the user reads it. Named schemes (SPEI, PIX, PSE, ACH, BREB, QR) keep
 * their name, and a rail this version does not know shows as it came, so a newer
 * backend never breaks the screen. `HOSTED` names the provider when one is given.
 */
export function rampRailLabel(
  rail: RampFiat['rail'] | (string & {}),
  options: { language?: 'en' | 'es' | 'pt'; provider?: string } = {},
): string {
  const language = options.language ?? 'en';
  if (rail === 'HOSTED' && options.provider) return `${HOSTED_AT[language]} ${options.provider}`;
  return RAIL_LABEL[language][rail] ?? rail;
}

/**
 * Every field the quote asks the user for, across its legs, once per key. A
 * field this SDK knows (the Pix key a sale pays out to) is labelled in
 * `language`; any other keeps the provider's words.
 */
export function rampQuoteFields(quote: RampQuote, language: PollarLanguage = 'en'): RampField[] {
  const fields = new Map<string, RampField>();
  for (const leg of quote.legs)
    for (const field of leg.requiredFields) if (!fields.has(field.key)) fields.set(field.key, localizedField(field, language));
  return [...fields.values()];
}

function localizedField(field: RampField, language: PollarLanguage): RampField {
  if (field.key !== 'pixKey' || field.type !== 'text') return field;
  const copy = COPY[language];
  return { ...field, label: copy.pixKey, hint: field.hint ?? copy.pixKeyHint };
}

/** A payment code given as text (an EMV string such as Pix copy and paste), not as an image's base64. */
function textPaymentCode(payload: string): boolean {
  return payload.startsWith('000201') && /^[\x20-\x7e]+$/.test(payload);
}

const CHAIN_NAME: Record<string, string> = {
  STELLAR: 'Stellar',
  POLYGON: 'Polygon',
  SOLANA: 'Solana',
  HEDERA: 'Hedera',
};

const EN = {
  assetOn: (code: string, chain: string) => `${code} on ${chain}`,
  buy: (what: string) => `Buy ${what}`,
  receive: (what: string) => `Receive ${what}`,
  convert: (from: string, to: string) => `Convert ${from} to ${to}`,
  sendTo: (where: string) => `Send to ${where}`,
  substitute: (delivered: string, planned: string) =>
    `The provider sent ${delivered} instead of ${planned}. It is converted to ${planned} in the next step, so nothing is lost.`,
  approveStep: (code: string | undefined) => `Allow ${code ?? 'the asset'} to be moved`,
  swapStep: (from: string, to: string) => `Swap ${from} to ${to}`,
  burnStep: (chain: string | null) => `Send from ${chain ?? 'your wallet'}`,
  attestationStep: 'Circle confirms the transfer',
  mintStep: (chain: string | null) => `Arrives on ${chain ?? 'the destination'}`,
  stepDone: 'Done',
  stepAwaitingApproval: 'Waiting for your approval',
  stepConfirmingOnChain: 'Confirming on chain',
  stepInProgress: 'In progress',
  stepSignsNext: 'You approve this next',
  stepWaiting: 'Waiting',
  invalidEmail: 'Enter a valid email address.',
  checkField: (label: string, hint: string | undefined) => (hint ? `Check the ${label}: ${hint}` : `Check the ${label}.`),
  limitMin: (side: RampQuoteLimit['side'], amount: string) =>
    `This route ${side === 'in' ? 'takes' : 'pays out'} at least ${amount}. Try a larger amount.`,
  limitMax: (side: RampQuoteLimit['side'], amount: string) =>
    `This route ${side === 'in' ? 'takes' : 'pays out'} at most ${amount}. Try a smaller amount.`,
  trustAsset: (code: string) =>
    `Your Stellar wallet must trust ${code} to receive it. Add the ${code} trustline and try again.`,
  linkWallet: (chain: string) =>
    `This route needs a ${chain} wallet, which this account does not have. Choose another network.`,
  walletSteps: {
    create_wallet: ['Create wallet', 'Creating…'],
    set_up_wallet: ['Set up wallet', 'Setting up…'],
    migrate_custody: ['Move wallet', 'Moving…'],
    set_up_recovery: ['Set up recovery', 'Opening…'],
  } as Record<RampWalletStep['action'], [label: string, busyLabel: string]>,
  heldStartAgain:
    'The provider order expired before the payment reached it. Your funds are safe in your wallet: try again to place a new order at the current price.',
  requirementForm: 'Answer a few questions to see this route',
  orderFixDetails: 'Some of your details were not accepted. Correct them and try again.',
  quoteFee: 'Fee',
  actionFixDetails: 'Correct my details',
  requirementRegistration: 'Register with the provider to see this route',
  requirementRegistryPending: 'Your details are under review',
  requirementRegistry: 'Confirm your details to see this route',
  requirementExpired: 'Your verification expired',
  requirementInProgress: 'Verification in progress',
  requirementDuplicate: 'This document is already linked to another account, so our team is reviewing it.',
  requirementUnderReview: 'Your verification is under review',
  requirementRejected: 'Verification was not approved',
  requirementVerify: 'Verify your identity to see this route',
  actionContinue: 'Continue',
  actionConfirm: 'Confirm',
  actionVerifyAgain: 'Verify again',
  actionVerify: 'Verify',
  trustlineLowReserve: (code: string) =>
    `Your wallet needs about 0.5 XLM to add the ${code} trustline. Add XLM, then try again.`,
  trustlineExternal: (code: string) =>
    `Your wallet adds the ${code} trustline itself. Add it from your wallet, then find the route again.`,
  trustlineNotApproved: (code: string) => `The ${code} trustline was not approved. Try again.`,
  trustlineFailed: (code: string) => `Could not add the ${code} trustline. Please try again.`,
  noRouteRejected: 'Your identity verification was not approved, so no route is available.',
  noRouteUnderReview: 'Your verification is under review. You do not need to do anything; refresh later to check again.',
  noRouteForPair: 'There is no route for this currency and asset right now. Choose another one.',
  noRouteForAmount: 'No route can take this amount right now. Try another amount.',
  noRouteUnavailable: 'Payments with this method are not available right now. Try again later.',
  noRouteRightNow: 'No route is available right now. Check what each route needs, or try again later.',
  routeUnavailable: 'This route is not available right now. Try again later or choose another route.',
  processing: 'Processing',
  completed: 'Transfer completed',
  failed: 'Transfer did not go through',
  refunded: 'Transfer refunded',
  onHold: 'On hold',
  contactSupport: 'Contact support',
  supportOrderId: 'Quote this order id:',
  pay: (amount: string, currency: string) => `Pay ${amount} ${currency}`,
  payOnProvider: 'Pay on the provider page',
  openPaymentPage: 'Open payment page',
  openStatusPage: 'Open status page',
  simulatePayment: 'Simulate payment',
  reference: 'Reference',
  authorize: 'Authorize your transfer',
  approveOnDevice: 'Approve on your device',
  kycTitle: 'Complete verification',
  kycLink: 'Complete verification',
  kycReviewing: 'Verification in review',
  payoutAccountTitle: 'Verifying your bank account',
  payoutAccountNote:
    'A test deposit of a few cents is sent to your account to confirm it is yours. This updates on its own; the sale goes on once it lands.',
  referenceRequired: 'Reference (required)',
  referenceNote:
    "Write the reference in the transfer's description or memo, exactly as shown. Without it the payment cannot be matched to your order.",
  pixCopyPaste: 'Pix copy and paste code',
  paymentCode: 'Payment code',
  pixKey: 'Pix key',
  pixKeyHint: 'The Pix key that receives the payment: CPF, CNPJ, email, phone or random key.',
};

const COPY: Record<PollarLanguage, typeof EN> = {
  en: EN,
  es: {
    assetOn: (code, chain) => `${code} en ${chain}`,
    buy: (what) => `Comprar ${what}`,
    receive: (what) => `Recibir ${what}`,
    convert: (from, to) => `Convertir ${from} a ${to}`,
    sendTo: (where) => `Enviar a ${where}`,
    substitute: (delivered, planned) =>
      `El proveedor envió ${delivered} en lugar de ${planned}. Se convierte a ${planned} en el siguiente paso, así que no se pierde nada.`,
    approveStep: (code) => `Permitir mover ${code ?? 'el activo'}`,
    swapStep: (from, to) => `Cambiar ${from} a ${to}`,
    burnStep: (chain) => `Enviar desde ${chain ?? 'tu billetera'}`,
    attestationStep: 'Circle confirma la transferencia',
    mintStep: (chain) => `Llega a ${chain ?? 'el destino'}`,
    stepDone: 'Listo',
    stepAwaitingApproval: 'Esperando tu aprobación',
    stepConfirmingOnChain: 'Confirmando en la red',
    stepInProgress: 'En curso',
    stepSignsNext: 'Apruebas esto a continuación',
    stepWaiting: 'En espera',
    invalidEmail: 'Ingresa un email válido.',
    checkField: (label, hint) => (hint ? `Revisa el campo ${label}: ${hint}` : `Revisa el campo ${label}.`),
    limitMin: (side, amount) => `Esta ruta ${side === 'in' ? 'acepta' : 'paga'} al menos ${amount}. Prueba con un monto mayor.`,
    limitMax: (side, amount) =>
      `Esta ruta ${side === 'in' ? 'acepta' : 'paga'} como máximo ${amount}. Prueba con un monto menor.`,
    trustAsset: (code) =>
      `Tu billetera Stellar debe confiar en ${code} para recibirlo. Agrega la trustline de ${code} e intenta de nuevo.`,
    linkWallet: (chain) => `Esta ruta necesita una billetera de ${chain}, que esta cuenta no tiene. Elige otra red.`,
    walletSteps: {
      create_wallet: ['Crear billetera', 'Creando…'],
      set_up_wallet: ['Configurar billetera', 'Configurando…'],
      migrate_custody: ['Mover billetera', 'Moviendo…'],
      set_up_recovery: ['Configurar recuperación', 'Abriendo…'],
    },
    heldStartAgain:
      'La orden del proveedor venció antes de que le llegara el pago. Tus fondos están seguros en tu billetera: intenta de nuevo para crear una orden nueva al precio actual.',
    requirementForm: 'Responde unas preguntas para ver esta ruta',
    orderFixDetails: 'Algunos de tus datos no fueron aceptados. Corrígelos y vuelve a intentarlo.',
    quoteFee: 'Comisión',
    actionFixDetails: 'Corregir mis datos',
    requirementRegistration: 'Regístrate con el proveedor para ver esta ruta',
    requirementRegistryPending: 'Tus datos están en revisión',
    requirementRegistry: 'Confirma tus datos para ver esta ruta',
    requirementExpired: 'Tu verificación venció',
    requirementInProgress: 'Verificación en curso',
    requirementDuplicate: 'Este documento ya está vinculado a otra cuenta, así que nuestro equipo lo está revisando.',
    requirementUnderReview: 'Tu verificación está en revisión',
    requirementRejected: 'La verificación no fue aprobada',
    requirementVerify: 'Verifica tu identidad para ver esta ruta',
    actionContinue: 'Continuar',
    actionConfirm: 'Confirmar',
    actionVerifyAgain: 'Verificar de nuevo',
    actionVerify: 'Verificar',
    trustlineLowReserve: (code) =>
      `Tu billetera necesita unos 0.5 XLM para agregar la trustline de ${code}. Agrega XLM e intenta de nuevo.`,
    trustlineExternal: (code) =>
      `Tu billetera agrega la trustline de ${code} por su cuenta. Agrégala desde tu billetera y luego busca la ruta de nuevo.`,
    trustlineNotApproved: (code) => `La trustline de ${code} no fue aprobada. Intenta de nuevo.`,
    trustlineFailed: (code) => `No se pudo agregar la trustline de ${code}. Intenta de nuevo.`,
    noRouteRejected: 'Tu verificación de identidad no fue aprobada, así que no hay ninguna ruta disponible.',
    noRouteUnderReview: 'Tu verificación está en revisión. No necesitas hacer nada; actualiza más tarde para volver a revisar.',
    noRouteForPair: 'No hay ninguna ruta para esta moneda y este activo en este momento. Elige otra.',
    noRouteForAmount: 'Ninguna ruta acepta este monto en este momento. Prueba con otro monto.',
    noRouteUnavailable: 'Los pagos con este método no están disponibles en este momento. Intenta más tarde.',
    noRouteRightNow: 'No hay ninguna ruta disponible en este momento. Revisa qué necesita cada ruta o intenta más tarde.',
    routeUnavailable: 'Esta ruta no está disponible en este momento. Intenta más tarde o elige otra ruta.',
    processing: 'Procesando',
    completed: 'Transferencia completada',
    failed: 'La transferencia no se completó',
    refunded: 'Transferencia reembolsada',
    onHold: 'En espera',
    contactSupport: 'Contactar a soporte',
    supportOrderId: 'Indica este id de orden:',
    pay: (amount, currency) => `Paga ${amount} ${currency}`,
    payOnProvider: 'Pagar en la página del proveedor',
    openPaymentPage: 'Abrir página de pago',
    openStatusPage: 'Abrir página de estado',
    simulatePayment: 'Simular pago',
    reference: 'Referencia',
    authorize: 'Autoriza tu transferencia',
    approveOnDevice: 'Aprueba en tu dispositivo',
    kycTitle: 'Completa la verificación',
    kycLink: 'Completar verificación',
    kycReviewing: 'Verificación en revisión',
    payoutAccountTitle: 'Verificando tu cuenta bancaria',
    payoutAccountNote:
      'Te enviamos un depósito de prueba de centavos para confirmar que la cuenta es tuya. Esto se actualiza solo; la venta sigue cuando llegue.',
    referenceRequired: 'Referencia (obligatoria)',
    referenceNote:
      'Escribe la referencia en la descripción o el concepto de la transferencia, tal como aparece. Sin ella el pago no se puede asociar a tu orden.',
    pixCopyPaste: 'Código Pix copia y pega',
    paymentCode: 'Código de pago',
    pixKey: 'Clave Pix',
    pixKeyHint: 'La clave Pix que recibe el pago: CPF, CNPJ, email, teléfono o clave aleatoria.',
  },
  pt: {
    assetOn: (code, chain) => `${code} na ${chain}`,
    buy: (what) => `Comprar ${what}`,
    receive: (what) => `Receber ${what}`,
    convert: (from, to) => `Converter ${from} em ${to}`,
    sendTo: (where) => `Enviar para ${where}`,
    substitute: (delivered, planned) =>
      `O provedor enviou ${delivered} em vez de ${planned}. Ele é convertido em ${planned} na próxima etapa, então nada se perde.`,
    approveStep: (code) => `Permitir mover ${code ?? 'o ativo'}`,
    swapStep: (from, to) => `Trocar ${from} por ${to}`,
    burnStep: (chain) => `Enviar de ${chain ?? 'sua carteira'}`,
    attestationStep: 'A Circle confirma a transferência',
    mintStep: (chain) => (chain ? `Chega na ${chain}` : 'Chega ao destino'),
    stepDone: 'Concluído',
    stepAwaitingApproval: 'Aguardando sua aprovação',
    stepConfirmingOnChain: 'Confirmando na rede',
    stepInProgress: 'Em andamento',
    stepSignsNext: 'Você aprova isto em seguida',
    stepWaiting: 'Aguardando',
    invalidEmail: 'Digite um email válido.',
    checkField: (label, hint) => (hint ? `Verifique o campo ${label}: ${hint}` : `Verifique o campo ${label}.`),
    limitMin: (side, amount) => `Esta rota ${side === 'in' ? 'aceita' : 'paga'} no mínimo ${amount}. Tente um valor maior.`,
    limitMax: (side, amount) => `Esta rota ${side === 'in' ? 'aceita' : 'paga'} no máximo ${amount}. Tente um valor menor.`,
    trustAsset: (code) =>
      `Sua carteira Stellar precisa confiar em ${code} para recebê-lo. Adicione a trustline de ${code} e tente novamente.`,
    linkWallet: (chain) => `Esta rota precisa de uma carteira ${chain}, que esta conta não tem. Escolha outra rede.`,
    walletSteps: {
      create_wallet: ['Criar carteira', 'Criando…'],
      set_up_wallet: ['Configurar carteira', 'Configurando…'],
      migrate_custody: ['Mover carteira', 'Movendo…'],
      set_up_recovery: ['Configurar recuperação', 'Abrindo…'],
    },
    heldStartAgain:
      'A ordem do provedor expirou antes de o pagamento chegar. Seus fundos estão seguros na sua carteira: tente novamente para criar uma nova ordem pelo preço atual.',
    requirementForm: 'Responda algumas perguntas para ver esta rota',
    orderFixDetails: 'Alguns dos seus dados não foram aceitos. Corrija-os e tente de novo.',
    quoteFee: 'Taxa',
    actionFixDetails: 'Corrigir meus dados',
    requirementRegistration: 'Cadastre-se no provedor para ver esta rota',
    requirementRegistryPending: 'Seus dados estão em análise',
    requirementRegistry: 'Confirme seus dados para ver esta rota',
    requirementExpired: 'Sua verificação expirou',
    requirementInProgress: 'Verificação em andamento',
    requirementDuplicate: 'Este documento já está vinculado a outra conta, então nossa equipe está analisando.',
    requirementUnderReview: 'Sua verificação está em análise',
    requirementRejected: 'A verificação não foi aprovada',
    requirementVerify: 'Verifique sua identidade para ver esta rota',
    actionContinue: 'Continuar',
    actionConfirm: 'Confirmar',
    actionVerifyAgain: 'Verificar de novo',
    actionVerify: 'Verificar',
    trustlineLowReserve: (code) =>
      `Sua carteira precisa de cerca de 0,5 XLM para adicionar a trustline de ${code}. Adicione XLM e tente novamente.`,
    trustlineExternal: (code) =>
      `Sua carteira adiciona a trustline de ${code} por conta própria. Adicione-a pela sua carteira e depois busque a rota de novo.`,
    trustlineNotApproved: (code) => `A trustline de ${code} não foi aprovada. Tente novamente.`,
    trustlineFailed: (code) => `Não foi possível adicionar a trustline de ${code}. Tente novamente.`,
    noRouteRejected: 'Sua verificação de identidade não foi aprovada, então nenhuma rota está disponível.',
    noRouteUnderReview:
      'Sua verificação está em análise. Você não precisa fazer nada; atualize mais tarde para conferir de novo.',
    noRouteForPair: 'Não há rota para esta moeda e este ativo no momento. Escolha outra.',
    noRouteForAmount: 'Nenhuma rota aceita este valor no momento. Tente outro valor.',
    noRouteUnavailable: 'Os pagamentos com este método não estão disponíveis no momento. Tente mais tarde.',
    noRouteRightNow: 'Nenhuma rota está disponível no momento. Veja o que cada rota precisa ou tente mais tarde.',
    routeUnavailable: 'Esta rota não está disponível no momento. Tente mais tarde ou escolha outra rota.',
    processing: 'Processando',
    completed: 'Transferência concluída',
    failed: 'A transferência não foi concluída',
    refunded: 'Transferência reembolsada',
    onHold: 'Em espera',
    contactSupport: 'Falar com o suporte',
    supportOrderId: 'Informe este id da ordem:',
    pay: (amount, currency) => `Pague ${amount} ${currency}`,
    payOnProvider: 'Pagar na página do provedor',
    openPaymentPage: 'Abrir página de pagamento',
    openStatusPage: 'Abrir página de status',
    simulatePayment: 'Simular pagamento',
    reference: 'Referência',
    authorize: 'Autorize sua transferência',
    approveOnDevice: 'Aprove no seu dispositivo',
    kycTitle: 'Conclua a verificação',
    kycLink: 'Concluir verificação',
    kycReviewing: 'Verificação em análise',
    payoutAccountTitle: 'Verificando sua conta bancária',
    payoutAccountNote:
      'Enviamos um depósito de teste de centavos para confirmar que a conta é sua. Isto se atualiza sozinho; a venda continua quando ele chegar.',
    referenceRequired: 'Referência (obrigatória)',
    referenceNote:
      'Escreva a referência na descrição ou mensagem da transferência, exatamente como aparece. Sem ela o pagamento não pode ser associado ao seu pedido.',
    pixCopyPaste: 'Código Pix copia e cola',
    paymentCode: 'Código de pagamento',
    pixKey: 'Chave Pix',
    pixKeyHint: 'A chave Pix que recebe o pagamento: CPF, CNPJ, email, telefone ou chave aleatória.',
  },
};

const nodeName = (node: RampOrderLeg['to'], language: PollarLanguage) =>
  node.kind === 'fiat' ? node.currency : COPY[language].assetOn(node.code, CHAIN_NAME[node.chain] ?? node.chain);

/** What a leg does, in the user's terms: "Pay in BOB", "Convert USDT to USDC", "Send USDC to Stellar". */
export function rampLegTitle(leg: Pick<RampOrderLeg, 'kind' | 'from' | 'to'>, language: PollarLanguage = 'en'): string {
  const copy = COPY[language];
  if (leg.kind === 'PROVIDER_ONRAMP') return copy.buy(nodeName(leg.to, language));
  if (leg.kind === 'PROVIDER_OFFRAMP') return copy.receive(nodeName(leg.to, language));
  if (leg.kind === 'SWAP' && leg.from.kind === 'asset' && leg.to.kind === 'asset')
    return copy.convert(leg.from.code, leg.to.code);
  return copy.sendTo(leg.to.kind === 'asset' ? (CHAIN_NAME[leg.to.chain] ?? leg.to.chain) : nodeName(leg.to, language));
}

/**
 * A line under a leg's title when the provider paid out an accepted substitute
 * (a provider's USDT for USDC): the swap after it converts the funds, and the user
 * should not read the other asset as a loss. Null when the leg delivered what it planned.
 */
export function rampLegNote(
  leg: Pick<RampOrderLeg, 'kind' | 'to' | 'fundsLocation'>,
  language: PollarLanguage = 'en',
): string | null {
  if (leg.kind !== 'PROVIDER_ONRAMP' || leg.to.kind !== 'asset' || !leg.fundsLocation) return null;
  const delivered = leg.fundsLocation.asset;
  if (delivered.toUpperCase() === leg.to.code.toUpperCase()) return null;
  return COPY[language].substitute(delivered, leg.to.code);
}

const chainName = (chain: string) => CHAIN_NAME[chain] ?? chain;

/** A chain step of a swap or bridge leg, in the user's terms: "Approve USDT", "Circle confirms the transfer". */
export function rampStepTitle(
  step: Pick<RampOrderLegStep, 'kind'>,
  leg: Pick<RampOrderLeg, 'from' | 'to'>,
  language: PollarLanguage = 'en',
): string {
  const copy = COPY[language];
  const from = leg.from.kind === 'asset' ? leg.from : null;
  const to = leg.to.kind === 'asset' ? leg.to : null;
  switch (step.kind) {
    case 'approve':
      return copy.approveStep(from?.code);
    case 'swap':
      return copy
        .swapStep(from?.code ?? '', to?.code ?? '')
        .replace(/\s+/g, ' ')
        .trim();
    case 'burn':
      return copy.burnStep(from ? chainName(from.chain) : null);
    case 'attestation':
      return copy.attestationStep;
    case 'mint':
      return copy.mintStep(to ? chainName(to.chain) : null);
  }
}

/** What a step is doing now, for the line beside its title. */
export function rampStepStatusText(step: Pick<RampOrderLegStep, 'status' | 'signs'>, language: PollarLanguage = 'en'): string {
  const copy = COPY[language];
  switch (step.status) {
    case 'done':
      return copy.stepDone;
    case 'awaiting_approval':
      return copy.stepAwaitingApproval;
    case 'confirming':
      return step.signs ? copy.stepConfirmingOnChain : copy.stepInProgress;
    default:
      return step.signs ? copy.stepSignsNext : copy.stepWaiting;
  }
}

const SIGNING_MODES = new Set(['COSIGNED', 'SELF_CUSTODY', 'EXTERNAL', 'APP_CUSTODY']);

/**
 * The next approval the order will ask for after the one it waits on now, as
 * a title, or null when none is left. A swap or bridge that has not planned
 * its steps yet counts once, by what it does. Every transaction is still
 * approved on its own: this only tells the user one more is coming.
 */
export function rampNextApproval(order: Pick<RampOrder, 'legs'>, language: PollarLanguage = 'en'): string | null {
  for (const leg of order.legs) {
    if (leg.status === 'COMPLETED' || ['HELD', 'FAILED', 'CANCELLED'].includes(leg.status)) continue;
    if (leg.steps.length) {
      const next = leg.steps.find((step) => step.signs && step.status === 'pending');
      if (next) return rampStepTitle(next, leg, language);
      continue;
    }
    // A fiat payment is no approval. An off-ramp's payment to the provider is one the user signs:
    // it is the next approval until the leg starts, and the one being asked for after that.
    if (leg.kind === 'PROVIDER_ONRAMP' || (leg.kind === 'PROVIDER_OFFRAMP' && leg.status !== 'PENDING')) continue;
    if (leg.signingMode && SIGNING_MODES.has(leg.signingMode)) return rampLegTitle(leg, language);
  }
  return null;
}

/**
 * Seconds the running leg should still take by its quote, or null without an
 * estimate; 0 once it is late (the caller says it takes longer than usual).
 */
/** Seconds left to pay before `expiresAt`, 0 once it passed; null when the provider set no deadline. */
export function rampPaymentTimeLeft(expiresAt: string | null | undefined, now = serverNow()): number | null {
  const at = expiresAt ? Date.parse(expiresAt) : NaN;
  if (Number.isNaN(at)) return null;
  return Math.max(0, Math.ceil((at - now) / 1000));
}

/** `47 h 05 min 09 s`, `05 min 09 s` or `09 s`: zero-padded, so a countdown keeps its width while it ticks. */
export function rampCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} h ${pad(m)} min ${pad(s % 60)} s`;
  if (m > 0) return `${pad(m)} min ${pad(s % 60)} s`;
  return `${pad(s)} s`;
}

export function rampLegTimeLeft(leg: Pick<RampOrderLeg, 'etaSeconds' | 'startedAt'>, now = serverNow()): number | null {
  if (leg.etaSeconds === null || !leg.startedAt) return null;
  const elapsed = (now - Date.parse(leg.startedAt)) / 1000;
  return Math.max(0, Math.ceil(leg.etaSeconds - elapsed));
}

// So an invalid address never round-trips to the provider, which rejects it with a generic VALIDATION_ERROR.
// One "@", a local part, and a dot inside the domain; read by index, since a
// backtracking pattern over user input is quadratic on a long one.
function isEmail(value: string): boolean {
  if (/\s/.test(value)) return false;
  const at = value.indexOf('@');
  if (at < 1 || at !== value.lastIndexOf('@')) return false;
  return value.slice(at + 2, -1).includes('.');
}

/**
 * A field a quote asks for is complete when it is filled and, for an email,
 * well-formed. An optional field may stay blank, but what is typed must be well-formed.
 */
export function rampFieldValid(field: Pick<RampField, 'type' | 'optional' | 'pattern'>, raw: string | undefined): boolean {
  const value = (raw ?? '').trim();
  if (!value) return field.optional === true;
  if (field.type === 'email' && !isEmail(value)) return false;
  return matchesWhole(field.pattern, value);
}

/** What is wrong with a filled-in value, or null while it is blank or valid (`rampFieldValid` says when it is complete). */
export function rampFieldError(
  field: Pick<RampField, 'type' | 'label' | 'hint' | 'pattern'>,
  raw: string | undefined,
  language: PollarLanguage = 'en',
): string | null {
  const value = (raw ?? '').trim();
  if (!value || rampFieldValid({ ...field, optional: true }, value)) return null;
  if (field.type === 'email') return COPY[language].invalidEmail;
  return COPY[language].checkField(field.label.toLowerCase(), field.hint);
}

/** Whether `value` matches the field's `pattern` whole; a pattern this runtime cannot read checks nothing. */
function matchesWhole(pattern: string | undefined, value: string): boolean {
  if (!pattern) return true;
  try {
    return new RegExp(`^(?:${pattern})$`).test(value);
  } catch {
    return true;
  }
}

/**
 * The step a leg is on, as a short status for a progress list. A leg that is
 * retrying on its own carries its last failure but is still running: only a
 * leg that stopped (held, failed, cancelled) is failed.
 */
export function rampLegStatus(leg: Pick<RampOrderLeg, 'status' | 'failure'>): 'pending' | 'active' | 'done' | 'failed' {
  if (leg.status === 'COMPLETED') return 'done';
  if (['HELD', 'FAILED', 'CANCELLED'].includes(leg.status)) return 'failed';
  return leg.status === 'PENDING' ? 'pending' : 'active';
}

/**
 * What the user ends with: the last leg's output, as received or else as planned.
 * `estimated` is true while only the planned amount is known.
 */
export function rampOrderReceive(order: Pick<RampOrder, 'legs'>): { amount: string; unit: string; estimated: boolean } | null {
  const last = order.legs[order.legs.length - 1];
  if (!last) return null;
  const estimated = !last.amountOutActual;
  const amount = last.amountOutActual ?? last.amountOutPlanned;
  const unit = last.to.kind === 'fiat' ? last.to.currency : last.to.code;
  return amount ? { amount, unit, estimated } : null;
}

export { rampOrderStopped } from './order-state';

/**
 * Whether a new quote is what the order asks for: it failed on a changed price
 * before anything moved. A held order with that failure has funds on the way,
 * so a new order would spend the user's balance a second time.
 */
export function rampCanRequote(order: Pick<RampOrder, 'state' | 'failure'>): boolean {
  return order.state === 'failed' && order.failure?.resolutionAction === 'accept_new_quote';
}

/**
 * The quote request that prices an order's ramp again: its direction, its fiat
 * and asset ends and the amount it took in. Null when the legs do not run
 * between a fiat and an asset.
 */
export function rampRequoteRequest(order: Pick<RampOrder, 'direction' | 'legs'>): RampQuoteRequest | null {
  const first = order.legs[0];
  const last = order.legs[order.legs.length - 1];
  if (!first || !last) return null;
  const [fiat, asset] = order.direction === 'ONRAMP' ? [first.from, last.to] : [last.to, first.from];
  if (fiat.kind !== 'fiat' || asset.kind !== 'asset') return null;
  return {
    direction: order.direction,
    fiat: { currency: fiat.currency, rail: fiat.rail, country: fiat.country },
    asset: { code: asset.code, identifier: asset.identifier, chain: asset.chain },
    amount: { value: first.amountInPlanned, denomination: 'in' },
  };
}

/** What the user is asked to do about a failure, by its `resolutionAction`. */
const RESOLUTION: Record<PollarLanguage, Record<string, string>> = {
  en: {
    accept_new_quote: 'The price changed. Get a new quote to continue.',
    add_funds: 'The wallet does not hold enough. Add funds and try again.',
    approve_again: 'The approval expired. Approve the step again.',
    automatic_retry: 'Retrying on its own. You do not need to do anything.',
    change_amount: 'This amount is outside what the route accepts. Try another amount.',
    complete_verification: 'Complete the identity verification to continue.',
    correct_input: 'Some details were not accepted. Check them and start again.',
    link_wallet: 'This route needs a wallet on another network.',
    create_wallet: 'You need a wallet to receive this. Create one to continue.',
    set_up_wallet: 'This route runs through another network. Set up your wallet there to continue.',
    migrate_custody: "Your wallet is still held by Pollar alone. Move it to your app's secure wallet to continue.",
    set_up_recovery: 'Your wallet needs a way to be recovered before it can sign. Add one, then try again.',
    add_trustline: 'Your Stellar wallet must trust the asset this route delivers. Add its trustline and try again.',
    sign_again: 'The signature expired. Sign the step again.',
    start_again: 'This transfer could not go through. Start a new one; nothing was charged.',
    // The app's gas wallet is short, which the user cannot fix: no support call, no order id (none exists yet).
    fund_gas_wallet: 'This route is not available right now. Try again later or choose another route.',
    // The app does not allow the wallet's signing mode for ramps: again nothing the user can do.
    enable_signing_mode: 'This route is not available for your wallet in this app. Choose another route.',
    wait_reconciliation: 'We are confirming where the funds are. You do not need to start again.',
    pollar_follows_up: 'We are looking into it. Your funds are safe; contact support with the order id if you need help.',
    contact_pollar: 'Something went wrong on our side. Contact support with the order id.',
  },
  es: {
    accept_new_quote: 'El precio cambió. Pide una nueva cotización para continuar.',
    add_funds: 'La billetera no tiene suficiente. Agrega fondos e intenta de nuevo.',
    approve_again: 'La aprobación venció. Aprueba el paso otra vez.',
    automatic_retry: 'Se está reintentando solo. No necesitas hacer nada.',
    change_amount: 'Este monto está fuera de lo que acepta la ruta. Prueba con otro monto.',
    complete_verification: 'Completa la verificación de identidad para continuar.',
    correct_input: 'Algunos datos no fueron aceptados. Revísalos y empieza de nuevo.',
    link_wallet: 'Esta ruta necesita una billetera en otra red.',
    create_wallet: 'Necesitas una billetera para recibir esto. Crea una para continuar.',
    set_up_wallet: 'Esta ruta pasa por otra red. Configura tu billetera allí para continuar.',
    migrate_custody:
      'Tu billetera todavía está solo en manos de Pollar. Muévela a la billetera segura de tu app para continuar.',
    set_up_recovery: 'Tu billetera necesita una forma de recuperarse antes de poder firmar. Agrega una e intenta de nuevo.',
    add_trustline:
      'Tu billetera Stellar debe confiar en el activo que entrega esta ruta. Agrega su trustline e intenta de nuevo.',
    sign_again: 'La firma venció. Firma el paso otra vez.',
    start_again: 'Esta transferencia no pudo completarse. Empieza una nueva; no se cobró nada.',
    fund_gas_wallet: 'Esta ruta no está disponible en este momento. Intenta más tarde o elige otra ruta.',
    enable_signing_mode: 'Esta ruta no está disponible para tu billetera en esta app. Elige otra ruta.',
    wait_reconciliation: 'Estamos confirmando dónde están los fondos. No necesitas empezar de nuevo.',
    pollar_follows_up:
      'Lo estamos revisando. Tus fondos están seguros; contacta al soporte con el id de la orden si necesitas ayuda.',
    contact_pollar: 'Algo salió mal de nuestro lado. Contacta al soporte con el id de la orden.',
  },
  pt: {
    accept_new_quote: 'O preço mudou. Peça uma nova cotação para continuar.',
    add_funds: 'A carteira não tem saldo suficiente. Adicione fundos e tente novamente.',
    approve_again: 'A aprovação expirou. Aprove a etapa de novo.',
    automatic_retry: 'Tentando de novo automaticamente. Você não precisa fazer nada.',
    change_amount: 'Este valor está fora do que a rota aceita. Tente outro valor.',
    complete_verification: 'Conclua a verificação de identidade para continuar.',
    correct_input: 'Alguns dados não foram aceitos. Confira-os e comece de novo.',
    link_wallet: 'Esta rota precisa de uma carteira em outra rede.',
    create_wallet: 'Você precisa de uma carteira para receber isto. Crie uma para continuar.',
    set_up_wallet: 'Esta rota passa por outra rede. Configure sua carteira lá para continuar.',
    migrate_custody:
      'Sua carteira ainda está somente sob a guarda da Pollar. Mova-a para a carteira segura do seu app para continuar.',
    set_up_recovery: 'Sua carteira precisa de uma forma de recuperação antes de poder assinar. Adicione uma e tente novamente.',
    add_trustline:
      'Sua carteira Stellar precisa confiar no ativo que esta rota entrega. Adicione a trustline dele e tente novamente.',
    sign_again: 'A assinatura expirou. Assine a etapa de novo.',
    start_again: 'Esta transferência não pôde ser concluída. Comece uma nova; nada foi cobrado.',
    fund_gas_wallet: 'Esta rota não está disponível no momento. Tente mais tarde ou escolha outra rota.',
    enable_signing_mode: 'Esta rota não está disponível para sua carteira neste app. Escolha outra rota.',
    wait_reconciliation: 'Estamos confirmando onde estão os fundos. Você não precisa começar de novo.',
    pollar_follows_up:
      'Estamos analisando. Seus fundos estão seguros; fale com o suporte informando o id da ordem se precisar de ajuda.',
    contact_pollar: 'Algo deu errado do nosso lado. Fale com o suporte informando o id da ordem.',
  },
};

/**
 * A decimal string with its thousands grouped: `14500.5` reads `14,500.5`, and
 * `14.500,5` in Spanish and Portuguese, where a comma marks the decimals.
 */
function groupedAmount(value: string, language: PollarLanguage): string {
  const [group, decimal] = language === 'en' ? [',', '.'] : ['.', ','];
  const [whole = '', fraction] = value.split('.');
  let grouped = '';
  for (let i = 0; i < whole.length; i++) {
    if (i > 0 && (whole.length - i) % 3 === 0) grouped += group;
    grouped += whole[i];
  }
  return fraction ? `${grouped}${decimal}${fraction}` : grouped;
}

/** Stablecoins worth one US dollar: a fee charged in one counts as the same amount of another. */
const USD_STABLES = new Set(['USDC', 'USDT']);

/**
 * What a quote's rate line says: one unit of the asset in the fiat before the fees the user
 * pays out of the amount, and those fees apart. A fixed fee (0.45 USDT a deposit) taken out
 * of a small amount would otherwise read as the rate (1,000 ARS for 0.11 USDC: "8,800 ARS a
 * USDC" when the price is 1,774). Fees the application pays (Pollar's, in credits) are not the
 * user's and stay out. `rate` is null when the quote prices nothing.
 */
export function rampQuoteRate(
  quote: Pick<RampQuote, 'amountIn' | 'amountOut' | 'legs'>,
  options: { direction: 'ONRAMP' | 'OFFRAMP'; assetCode: string; fiatCurrency: string; language?: PollarLanguage },
): { rate: string | null; fees: string | null; feeLabel: string } {
  const language = options.language ?? 'en';
  const feeLabel = COPY[language].quoteFee;
  const amountIn = Number(quote.amountIn);
  const amountOut = Number(quote.amountOut);
  const byCurrency = new Map<string, number>();
  for (const leg of quote.legs ?? [])
    for (const fee of leg.providerFees ?? []) {
      const amount = Number(fee.amount);
      if (fee.payer !== 'END_USER' || fee.settlement !== 'INLINE' || !(amount > 0)) continue;
      byCurrency.set(fee.currency, (byCurrency.get(fee.currency) ?? 0) + amount);
    }
  const sameAsset = (currency: string) =>
    currency === options.assetCode || (USD_STABLES.has(currency) && USD_STABLES.has(options.assetCode));
  let cryptoFee = 0;
  let fiatFee = 0;
  for (const [currency, amount] of byCurrency) {
    if (currency === options.fiatCurrency) fiatFee += amount;
    else if (sameAsset(currency)) cryptoFee += amount;
  }
  const onramp = options.direction === 'ONRAMP';
  const fiat = onramp ? amountIn - fiatFee : amountOut + fiatFee;
  const crypto = onramp ? amountOut + cryptoFee : amountIn - cryptoFee;
  const format = (value: number, digits: number) => value.toLocaleString(language, { maximumFractionDigits: digits });
  const rate =
    amountIn > 0 && amountOut > 0 && fiat > 0 && crypto > 0
      ? `1 ${options.assetCode} ≈ ${format(fiat / crypto, 2)} ${options.fiatCurrency}`
      : null;
  const fees = byCurrency.size
    ? [...byCurrency].map(([currency, amount]) => `${format(amount, 6)} ${currency}`).join(' + ')
    : null;
  return { rate, fees, feeLabel };
}

/** The bound the amount broke, worded for the user; null when the rejection names none. */
function limitText(code: string | undefined, limit: RampQuoteLimit | undefined, language: PollarLanguage): string | null {
  if (!limit) return null;
  const copy = COPY[language];
  if (code === 'LIMIT_BELOW_MINIMUM' && limit.min !== null)
    return copy.limitMin(limit.side, `${groupedAmount(limit.min, language)} ${limit.currency}`);
  if (code === 'LIMIT_ABOVE_MAXIMUM' && limit.max !== null)
    return copy.limitMax(limit.side, `${groupedAmount(limit.max, language)} ${limit.currency}`);
  return null;
}

/** The asset a missing trustline names in its `detail` (`CODE:ISSUER`); null for any other detail. */
function trustlineCode(action: string, detail: string | null | undefined): string | null {
  if (action !== 'add_trustline' || !detail) return null;
  const [code, issuer, ...rest] = detail.split(':');
  return code && issuer && !rest.length && /^[A-Za-z0-9]{1,12}$/.test(code) && /^G[A-Z2-7]{55}$/.test(issuer) ? code : null;
}

/**
 * The text for a failure's `resolutionAction`; anything unknown asks the user to contact support.
 * An amount out of a route's limits names the bound when the failure carries it (`limit`), and a
 * missing trustline names its asset, and a missing wallet its network.
 */
export function rampResolutionText(
  failure: Pick<RampFailure, 'resolutionAction'> & {
    code?: string;
    detail?: string | null | undefined;
    limit?: RampQuoteLimit | undefined;
  },
  language: PollarLanguage = 'en',
): string {
  const trust = trustlineCode(failure.resolutionAction, failure.detail);
  if (trust) return COPY[language].trustAsset(trust);
  const missingOn = failure.resolutionAction === 'link_wallet' && failure.detail ? own(CHAIN_NAME, failure.detail) : undefined;
  if (missingOn) return COPY[language].linkWallet(missingOn);
  const resolution = RESOLUTION[language];
  return (
    limitText(failure.code, failure.limit, language) ?? own(resolution, failure.resolutionAction) ?? resolution.contact_pollar!
  );
}

/** The table's own text for a key the server sent: a key named like an Object member (`constructor`) finds nothing. */
function own(table: Record<string, string | undefined>, key: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
}

/** A wallet step a dropped route asks for, and the button that runs it (`PollarClient.runRampWalletStep`). */
export interface RampWalletStep {
  action: 'create_wallet' | 'set_up_wallet' | 'migrate_custody' | 'set_up_recovery';
  /** The chain to set the wallet up on, for `set_up_wallet`. */
  chain: RampWalletSetupChain | null;
  label: string;
  busyLabel: string;
}

/** The wallet step a dropped route asks the user for; null when it drops for another reason. */
export function rampWalletStep(
  rejection: Pick<RampQuoteRejection, 'failure'>,
  language: PollarLanguage = 'en',
): RampWalletStep | null {
  const { resolutionAction, detail } = rejection.failure;
  const step = (action: RampWalletStep['action'], chain: RampWalletStep['chain']): RampWalletStep => {
    const [label, busyLabel] = COPY[language].walletSteps[action];
    return { action, chain, label, busyLabel };
  };
  if (resolutionAction === 'create_wallet') return step(resolutionAction, null);
  if (resolutionAction === 'set_up_wallet' && (detail === 'POLYGON' || detail === 'SOLANA'))
    return step(resolutionAction, detail);
  if (resolutionAction === 'migrate_custody') return step(resolutionAction, null);
  if (resolutionAction === 'set_up_recovery') return step(resolutionAction, null);
  return null;
}

/** Why a leg stopped, by its failure `code`, in words the user can act on. */
const REASON: Record<PollarLanguage, Partial<Record<string, string>>> = {
  en: {
    PROVIDER_ORDER_EXPIRED: 'The payment was not made in time, so the order was cancelled.',
    PROVIDER_PAYMENT_LATE: 'The payment arrived after the order had closed.',
    PROVIDER_REJECTED: 'The payment provider did not accept the order.',
    PROVIDER_QUOTE_CHANGED: 'The price changed before the order was placed.',
    PROVIDER_INVALID_INPUT: 'Some of your details were not accepted.',
    PROVIDER_VERIFICATION_REQUIRED: 'Your identity has to be verified first.',
    PROVIDER_UNAVAILABLE: 'The payment provider is not responding.',
    PROVIDER_RATE_LIMITED: 'The payment provider is not responding.',
    SIGNATURE_EXPIRED: 'The transaction was not signed in time.',
    COSIGN_REJECTED: 'The approval was declined.',
    COSIGN_REQUEST_EXPIRED: 'The approval was not given in time.',
    CHAIN_INSUFFICIENT_BALANCE: 'The wallet did not hold enough to pay.',
    CHAIN_INSUFFICIENT_GAS: 'There was not enough to pay the network fee.',
    LIMIT_BELOW_MINIMUM: 'The amount is below what this route accepts.',
    LIMIT_ABOVE_MAXIMUM: 'The amount is above what this route accepts.',
    ORDER_CANCELLED: 'The order was cancelled.',
  },
  es: {
    PROVIDER_ORDER_EXPIRED: 'El pago no se hizo a tiempo, así que la orden se canceló.',
    PROVIDER_PAYMENT_LATE: 'El pago llegó después de que la orden se cerró.',
    PROVIDER_REJECTED: 'El proveedor de pagos no aceptó la orden.',
    PROVIDER_QUOTE_CHANGED: 'El precio cambió antes de crear la orden.',
    PROVIDER_INVALID_INPUT: 'Algunos de tus datos no fueron aceptados.',
    PROVIDER_VERIFICATION_REQUIRED: 'Primero hay que verificar tu identidad.',
    PROVIDER_UNAVAILABLE: 'El proveedor de pagos no está respondiendo.',
    PROVIDER_RATE_LIMITED: 'El proveedor de pagos no está respondiendo.',
    SIGNATURE_EXPIRED: 'La transacción no se firmó a tiempo.',
    COSIGN_REJECTED: 'La aprobación fue rechazada.',
    COSIGN_REQUEST_EXPIRED: 'La aprobación no se dio a tiempo.',
    CHAIN_INSUFFICIENT_BALANCE: 'La billetera no tenía suficiente para pagar.',
    CHAIN_INSUFFICIENT_GAS: 'No había suficiente para pagar la comisión de red.',
    LIMIT_BELOW_MINIMUM: 'El monto está por debajo de lo que acepta esta ruta.',
    LIMIT_ABOVE_MAXIMUM: 'El monto está por encima de lo que acepta esta ruta.',
    ORDER_CANCELLED: 'La orden fue cancelada.',
  },
  pt: {
    PROVIDER_ORDER_EXPIRED: 'O pagamento não foi feito a tempo, então a ordem foi cancelada.',
    PROVIDER_PAYMENT_LATE: 'O pagamento chegou depois que a ordem foi encerrada.',
    PROVIDER_REJECTED: 'O provedor de pagamentos não aceitou a ordem.',
    PROVIDER_QUOTE_CHANGED: 'O preço mudou antes de a ordem ser criada.',
    PROVIDER_INVALID_INPUT: 'Alguns dos seus dados não foram aceitos.',
    PROVIDER_VERIFICATION_REQUIRED: 'Primeiro é preciso verificar sua identidade.',
    PROVIDER_UNAVAILABLE: 'O provedor de pagamentos não está respondendo.',
    PROVIDER_RATE_LIMITED: 'O provedor de pagamentos não está respondendo.',
    SIGNATURE_EXPIRED: 'A transação não foi assinada a tempo.',
    COSIGN_REJECTED: 'A aprovação foi recusada.',
    COSIGN_REQUEST_EXPIRED: 'A aprovação não foi dada a tempo.',
    CHAIN_INSUFFICIENT_BALANCE: 'A carteira não tinha saldo suficiente para pagar.',
    CHAIN_INSUFFICIENT_GAS: 'Não havia saldo suficiente para a taxa de rede.',
    LIMIT_BELOW_MINIMUM: 'O valor está abaixo do que esta rota aceita.',
    LIMIT_ABOVE_MAXIMUM: 'O valor está acima do que esta rota aceita.',
    ORDER_CANCELLED: 'A ordem foi cancelada.',
  },
};

/** Why a leg stopped, for the line under it; null for a code with nothing useful to tell the user. */
export function rampFailureReason(failure: Pick<RampFailure, 'code'>, language: PollarLanguage = 'en'): string | null {
  return own(REASON[language], failure.code) ?? null;
}

/** The order asks the user to reach support: nothing they can fix, and Pollar or the provider owns it. */
export function rampFailureNeedsSupport(failure: Pick<RampFailure, 'resolutionAction'>): boolean {
  return failure.resolutionAction === 'pollar_follows_up' || failure.resolutionAction === 'contact_pollar';
}

/**
 * The support contact a modal shows: the `support` the app's code passed to the
 * client, whole, or else the one the dashboard set (`application.support` in the
 * app config, Pollar's support email when the app set none). Null when neither is known.
 */
export function rampSupportContact(
  client: PollarSupportContact | null | undefined,
  app: { email: string; url: string | null } | null | undefined,
): PollarSupportContact | null {
  if (client && (client.email || client.url)) return client;
  if (!app) return null;
  return app.url ? { email: app.email, url: app.url } : { email: app.email };
}

/** The words for the support contact line in the order screen. */
export function rampSupportCopy(language: PollarLanguage = 'en'): { action: string; orderId: string } {
  const copy = COPY[language];
  return { action: copy.contactSupport, orderId: copy.supportOrderId };
}

/** What a held order asks instead, where it differs: its funds moved and wait where they are. */
const HELD_RESOLUTION = (language: PollarLanguage): Record<string, string> => ({
  start_again: COPY[language].heldStartAgain,
  // New terms on an order whose funds are on the way are settled with support, not by a second order.
  accept_new_quote: RESOLUTION[language].pollar_follows_up!,
});

/** The text for an order's failure, told apart when the order is held with its funds already moved. */
export function rampOrderResolutionText(
  order: Pick<RampOrder, 'failure' | 'legs'>,
  language: PollarLanguage = 'en',
): string | null {
  if (!order.failure) return null;
  const step = rampOrderRequirement(order, language);
  if (step) return step.message;
  const held = order.legs.some((leg) => leg.status === 'HELD');
  return (
    (held ? HELD_RESOLUTION(language)[order.failure.resolutionAction] : undefined) ??
    rampResolutionText(order.failure, language)
  );
}

/**
 * The step an order that failed on the user waits on (`failure.requirement`): what it says and
 * the button that opens it, null when the order names none. A form is a refused answer to
 * correct (an email the provider has on another customer); any other step reads as on a route.
 */
export function rampOrderRequirement(
  order: Pick<RampOrder, 'failure'>,
  language: PollarLanguage = 'en',
): { requirement: RampQuoteRequirement; message: string; action: string | null } | null {
  const requirement = order.failure?.requirement;
  if (!requirement) return null;
  if (requirement.type === 'FORM') {
    const copy = COPY[language];
    return { requirement, message: copy.orderFixDetails, action: copy.actionFixDetails };
  }
  return { requirement, ...rampRequirementCopy(requirement, language) };
}

/**
 * What a route held back by a verification step says, and the button that opens
 * the step. A step under review or refused has nothing the user can do from the
 * widget, so it offers no button.
 */
export function rampRequirementCopy(
  requirement: Pick<RampQuoteRequirement, 'type' | 'status' | 'reviewReason'>,
  language: PollarLanguage = 'en',
): {
  message: string;
  action: string | null;
} {
  const copy = COPY[language];
  if (requirement.type === 'FORM') return { message: copy.requirementForm, action: copy.actionContinue };
  if (requirement.type === 'PROVIDER_REGISTRATION')
    return { message: copy.requirementRegistration, action: copy.actionContinue };
  if (requirement.type === 'REGISTRY_CHECK')
    return requirement.status === 'pending'
      ? { message: copy.requirementRegistryPending, action: null }
      : { message: copy.requirementRegistry, action: copy.actionConfirm };
  switch (requirement.status) {
    case 'expired':
      return { message: copy.requirementExpired, action: copy.actionVerifyAgain };
    case 'pending':
      if (!requirement.reviewReason) return { message: copy.requirementInProgress, action: copy.actionContinue };
      return {
        message: requirement.reviewReason === 'DUPLICATE_DOCUMENT' ? copy.requirementDuplicate : copy.requirementUnderReview,
        action: null,
      };
    case 'rejected':
      return { message: copy.requirementRejected, action: null };
    default:
      return { message: copy.requirementVerify, action: copy.actionVerify };
  }
}

/**
 * The Stellar asset a route dropped for a missing trustline delivers, to trust
 * with `setTrustline`; null for any other rejection.
 */
export function rampTrustlineAsset(rejection: Pick<RampQuoteRejection, 'legs' | 'failure'>): {
  code: string;
  issuer: string;
} | null {
  if (rejection.failure.resolutionAction !== 'add_trustline') return null;
  const leg = rejection.legs.find((l) => l.index === rejection.failure.legIndex) ?? rejection.legs[rejection.legs.length - 1];
  const to = leg?.to;
  if (to?.kind !== 'asset' || to.chain !== 'STELLAR' || !to.identifier) return null;
  return { code: to.code, issuer: to.identifier };
}

/** What a refused `setTrustline` tells the user, by the API's code; never the raw detail, which can carry an address. */
export function rampTrustlineErrorText(outcome: { code?: string }, assetCode: string, language: PollarLanguage = 'en'): string {
  const copy = COPY[language];
  if (outcome.code === 'TX_LOW_RESERVE') return copy.trustlineLowReserve(assetCode);
  if (outcome.code === 'TX_EXTERNAL_WALLET_SERVER_SIGN') return copy.trustlineExternal(assetCode);
  if (outcome.code?.startsWith('SDK_COSIGN_')) return copy.trustlineNotApproved(assetCode);
  return copy.trustlineFailed(assetCode);
}

/**
 * Why no route was offered: the fix every rejected route shares, else a change of
 * amount. When every route waits on a verification the user cannot act on (under
 * review or refused), it says so instead of asking them to verify.
 */
export function rampNoRouteText(
  rejected: Array<Pick<RampQuoteRejection, 'failure'> & Partial<Pick<RampQuoteRejection, 'requirement'>>>,
  language: PollarLanguage = 'en',
): string {
  const copy = COPY[language];
  const requirements = rejected.map((r) => r.requirement);
  if (requirements.length && requirements.every((req) => req && rampRequirementCopy(req).action === null)) {
    return requirements.every((req) => req!.status === 'rejected') ? copy.noRouteRejected : copy.noRouteUnderReview;
  }
  // Nothing was even tried: no rail joins this currency and asset, whatever the amount.
  if (!rejected.length) return copy.noRouteForPair;
  if (rejected.every((r) => r.failure.resolutionAction === 'automatic_retry')) return copy.noRouteUnavailable;
  const texts = [...new Set(rejected.map((r) => rampRouteRejectionText(r.failure, language)))];
  if (texts.length === 1) return texts[0]!;
  // Each route misses a trustline, to a different asset: still a trustline to add, not a route to wait for.
  if (rejected.every((r) => r.failure.resolutionAction === 'add_trustline')) return RESOLUTION[language].add_trustline!;
  return rejected.some((r) => r.failure.resolutionAction === 'change_amount') ? copy.noRouteForAmount : copy.noRouteRightNow;
}

/**
 * The text for a route dropped while quoting. Like `rampResolutionText`, except that
 * `automatic_retry` says the route is unavailable: a quote has no order behind it,
 * so nothing retries on the user's behalf, and a provider that is down can stay down
 * for days.
 */
export function rampRouteRejectionText(
  failure: Parameters<typeof rampResolutionText>[0],
  language: PollarLanguage = 'en',
): string {
  if (failure.resolutionAction === 'automatic_retry') return COPY[language].routeUnavailable;
  return rampResolutionText(failure, language);
}

/** What the provider says to do for the verification steps still on the user, joined; null when none says. */
function kycNote(steps: unknown): string | null {
  if (!Array.isArray(steps)) return null;
  const said = steps
    .filter((step): step is { status?: unknown; instructions: string } => {
      const s = step as { status?: unknown; instructions?: unknown } | null;
      return !!s && s.status === 'required' && typeof s.instructions === 'string' && s.instructions.trim() !== '';
    })
    .map((step) => step.instructions.trim());
  return said.length ? said.join(' ') : null;
}

/** Whether every verification step left is on the provider's side: nothing for the user to do but wait. */
/** The step id a ramp adapter gives the verification of the user's payout bank account. */
const PAYOUT_ACCOUNT_STEP = 'payout-account';

function payoutAccountPending(steps: unknown): boolean {
  return (
    Array.isArray(steps) &&
    steps.some((step) => {
      const s = step as { stepId?: unknown; status?: unknown } | null;
      return !!s && s.stepId === PAYOUT_ACCOUNT_STEP && s.status === 'awaiting_provider';
    })
  );
}

function kycAwaitingProvider(steps: unknown): boolean {
  if (!Array.isArray(steps) || steps.length === 0) return false;
  const statuses = steps.map((step) => (step as { status?: unknown } | null)?.status);
  return statuses.includes('awaiting_provider') && !statuses.includes('required');
}

/** The action as a screen shows it; platforms supply the controls, links and QR rendering. */
export function describeRampAction(
  order: Pick<RampOrder, 'pendingAction' | 'state'> & Partial<Pick<RampOrder, 'failure' | 'nextPollAfter'>>,
  language: PollarLanguage = 'en',
): {
  action: RampPendingAction | null;
  title: string;
  canSign: boolean;
  canApprove: boolean;
  scannable: RampScannable | null;
  /** A QR payment that arrived without its code rendered: there is nothing to pay with, and the screen says so. */
  codeMissing: boolean;
  /**
   * A text payment code that arrived without its rendered image (a Pix copy and
   * paste string): the screen draws the QR from `value` if it can, and offers it to copy.
   */
  pasteCode: { label: string; value: string } | null;
  details: Array<{ label: string; value: string }>;
  link: string | null;
  /** What the button that opens `link` says; null when there is no link. */
  linkLabel: string | null;
  /** A sandbox payment: nothing real is paid, and `link` is where the transfer is simulated. */
  simulated: boolean;
  /** The provider's own words on what the user does next, for a step with nothing to open. */
  note: string | null;
  /** A payment whose window has closed: its code, details and page are no longer shown. */
  paymentClosed: boolean;
  /** When the payment or signature must be done by; null when it does not lapse. */
  expiresAt: string | null;
} {
  const copy = COPY[language];
  const action = order.pendingAction;
  const expiresAt = action && 'expiresAt' in action && typeof action.expiresAt === 'string' ? action.expiresAt : null;
  const base = {
    action,
    title: copy.processing,
    canSign: false,
    canApprove: false,
    scannable: null,
    codeMissing: false,
    pasteCode: null as { label: string; value: string } | null,
    details: [] as Array<{ label: string; value: string }>,
    link: null as string | null,
    linkLabel: null as string | null,
    simulated: false,
    note: null as string | null,
    paymentClosed: false,
    expiresAt,
  };
  if (order.state === 'completed') return { ...base, title: copy.completed };
  if (order.state === 'failed') return { ...base, title: copy.failed };
  if (order.state === 'refunded') return { ...base, title: copy.refunded };
  if (order.failure && order.nextPollAfter === null && !action) return { ...base, title: copy.onHold };
  if (!action) return base;
  switch (action.kind) {
    case 'FIAT_PAYMENT': {
      const instructions = action.instructions;
      const title = copy.pay(instructions.amount, instructions.currency);
      // Past its window a code or account would take money the order no longer waits for.
      if (expiresAt && Date.parse(expiresAt) <= serverNow()) return { ...base, title, paymentClosed: true };
      if (instructions.kind === 'hosted') {
        const link = safeRampUrl(instructions.url);
        return { ...base, title, link, linkLabel: link ? copy.payOnProvider : null, codeMissing: !link };
      }
      const link = instructions.link ? safeRampUrl(instructions.link) : null;
      const simulated = instructions.kind === 'bank_transfer' && instructions.simulated === true && link !== null;
      const page = {
        link,
        linkLabel: !link
          ? null
          : simulated
            ? copy.simulatePayment
            : instructions.kind === 'qr'
              ? copy.openPaymentPage
              : copy.openStatusPage,
        simulated,
      };
      if (instructions.kind === 'qr') {
        // Every EMV code starts 000201; only a Pix one pays in BRL.
        const codeLabel = instructions.currency === 'BRL' ? copy.pixCopyPaste : copy.paymentCode;
        const scannable = instructions.scannable
          ? {
              ...instructions.scannable,
              payloadLabel: instructions.scannable.payloadLabel === null ? null : codeLabel,
            }
          : null;
        const pasteCode =
          !scannable && textPaymentCode(instructions.payload) ? { label: codeLabel, value: instructions.payload } : null;
        return {
          ...base,
          title,
          ...page,
          scannable,
          pasteCode,
          codeMissing: !scannable && !pasteCode && !link,
        };
      }
      // The provider matches a transfer to the order by this reference alone.
      return {
        ...base,
        title,
        ...page,
        details: [
          ...instructions.details,
          ...(instructions.reference ? [{ label: copy.referenceRequired, value: instructions.reference }] : []),
        ],
        note: instructions.reference ? copy.referenceNote : null,
      };
    }
    case 'SIGNATURE':
      return { ...base, title: copy.authorize, canSign: Date.parse(action.expiresAt) > serverNow() };
    case 'COSIGN_APPROVAL':
      return { ...base, title: copy.approveOnDevice, canApprove: true };
    case 'KYC': {
      const link = action.url ? safeRampUrl(action.url) : null;
      // A provider verifying the payout account (a test deposit to it): said in the user's language, never naming the provider.
      if (!link && payoutAccountPending(action.steps))
        return { ...base, title: copy.payoutAccountTitle, note: copy.payoutAccountNote };
      return {
        ...base,
        title: !link && kycAwaitingProvider(action.steps) ? copy.kycReviewing : copy.kycTitle,
        link,
        linkLabel: link ? copy.kycLink : null,
        // Beside a link too: why the provider asks (a second check of one document) is the user's only clue.
        note: kycNote(action.steps),
      };
    }
    default:
      return base;
  }
}
