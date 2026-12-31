import { EVM_CHAIN_INFO } from '@pollar/core';
import type { PollarLanguage, WalletChain } from '@pollar/core';

/** Proper names, the same in every language. */
const CHAIN_NAMES: Record<WalletChain, string> = {
  STELLAR: 'Stellar',
  SOLANA: 'Solana',
  HEDERA: 'Hedera',
  POLYGON: EVM_CHAIN_INFO.POLYGON.label,
  ARBITRUM: EVM_CHAIN_INFO.ARBITRUM.label,
  BASE: EVM_CHAIN_INFO.BASE.label,
  ARC: EVM_CHAIN_INFO.ARC.label,
};

export type TxReviewCopy = (typeof TX_REVIEW_COPY)[PollarLanguage];

export const TX_REVIEW_COPY: Record<
  PollarLanguage,
  {
    titles: {
      send: (amount: string) => string;
      bridge: (amount: string, chain: string) => string;
      approveAmount: (amount: string) => string;
      approveUpTo: (amount: string) => string;
      approveAll: (asset: string) => string;
      swap: (from: string, to: string) => string;
      payment: (amount: string, to: string) => string;
      createAccount: string;
      activateWallet: string;
      addAsset: (asset: string) => string;
      signIn: string;
    };
    /** A provider's sign-in: it proves the account is the user's, and moves nothing. */
    signIn: {
      body: string;
      noMoney: string;
      nothingSent: string;
    };
    earn: {
      deposit: string;
      withdraw: string;
      depositInto: (target: string) => string;
      withdrawFrom: (source: string) => string;
      depositAmount: (amount: string) => string;
      withdrawAmount: (amount: string) => string;
      /** The opportunity's place in the flow when its name is not known. */
      fallbackName: string;
      deposited: (amount: string, target: string, chain: string) => string;
      withdrew: (amount: string, source: string, chain: string) => string;
      depositedOn: (amount: string, chain: string) => string;
      withdrewOn: (amount: string, chain: string) => string;
    };
    yourWallet: string;
    newAccount: string;
    atLeast: string;
    feeSponsored: string;
    feePaid: string;
    /** The app covers everything the action costs, the account's reserve included. */
    feeFree: string;
    leads: { activateWallet: string; addAsset: string; approve: string; approveUpTo: string };
    showDetails: string;
    hideDetails: string;
    chains: Record<WalletChain, string>;
    rows: {
      description: string;
      network: string;
      from: string;
      to: string;
      amount: string;
      receiveMin: string;
      sendMax: string;
      via: string;
      fee: string;
      feeCovered: string;
      feeWallet: string;
      opportunity: string;
      apy: string;
      contract: string;
      method: string;
      asset: string;
      expiresIn: string;
      rawTx: string;
      txHash: string;
      deliversTo: string;
      memo: string;
      /** An amount whose token decimals are not known: the integer the contract counts in. */
      amountBaseUnits: string;
      call: (n: number) => string;
    };
    viewOnExplorer: string;
  }
> = {
  en: {
    titles: {
      send: (amount) => `Send ${amount}`,
      bridge: (amount, chain) => `Move ${amount} to ${chain}`,
      approveAmount: (amount) => `Allow moving ${amount}`,
      approveUpTo: (amount) => `Allow moving up to ${amount}`,
      approveAll: (asset) => `Allow moving your ${asset}`,
      swap: (from, to) => `Swap ${from} for ${to}`,
      payment: (amount, to) => `Pay ${amount} to ${to}`,
      createAccount: 'Create an account',
      activateWallet: 'Activate your wallet',
      addAsset: (asset) => `Add ${asset} to your wallet`,
      signIn: "Confirm it's you",
    },
    signIn: {
      body: 'The payment provider needs to confirm this account is yours before it can process your order.',
      noMoney: 'No money moves',
      nothingSent: 'Nothing is sent',
    },
    earn: {
      deposit: 'Deposit',
      withdraw: 'Withdraw',
      depositInto: (target) => `Deposit into ${target}`,
      withdrawFrom: (source) => `Withdraw from ${source}`,
      depositAmount: (amount) => `Deposit ${amount}`,
      withdrawAmount: (amount) => `Withdraw ${amount}`,
      fallbackName: 'Earn',
      deposited: (amount, target, chain) => `Deposited ${amount} into the ${target} on ${chain}`,
      withdrew: (amount, source, chain) => `Withdrew ${amount} from the ${source} on ${chain}`,
      depositedOn: (amount, chain) => `Deposited ${amount} on ${chain}`,
      withdrewOn: (amount, chain) => `Withdrew ${amount} on ${chain}`,
    },
    yourWallet: 'Your wallet',
    newAccount: 'New account',
    atLeast: 'at least',
    feeSponsored: 'The app pays the network fee',
    feePaid: 'You pay the network fee',
    feeFree: 'Free, the app covers it',
    leads: {
      activateWallet: 'One step, done only once.',
      addAsset: 'So your wallet can receive it.',
      approve: "It's a permission for the next step. No money moves yet.",
      approveUpTo:
        "It's a permission for this transfer and the next ones, up to this amount. No money moves yet, and your USDC stays yours to use.",
    },
    showDetails: 'Show details',
    hideDetails: 'Hide details',
    chains: CHAIN_NAMES,
    rows: {
      description: 'Description',
      network: 'Network',
      from: 'From',
      to: 'To',
      amount: 'Amount',
      receiveMin: 'Receive at least',
      sendMax: 'Send at most',
      via: 'Via',
      fee: 'Network fee',
      feeCovered: 'Covered by the app',
      feeWallet: 'Paid by your wallet',
      opportunity: 'Opportunity',
      apy: 'APY after fees',
      contract: 'Contract',
      method: 'Method',
      asset: 'Asset',
      expiresIn: 'Expires in',
      rawTx: 'Raw transaction',
      txHash: 'Transaction hash',
      deliversTo: 'Delivers to',
      memo: 'Memo',
      amountBaseUnits: 'Amount (smallest units of the token)',
      call: (n) => `Call ${n}`,
    },
    viewOnExplorer: 'View on explorer',
  },
  es: {
    titles: {
      send: (amount) => `Enviar ${amount}`,
      bridge: (amount, chain) => `Mover ${amount} a ${chain}`,
      approveAmount: (amount) => `Permite mover ${amount}`,
      approveUpTo: (amount) => `Permite mover hasta ${amount}`,
      approveAll: (asset) => `Permite mover tus ${asset}`,
      swap: (from, to) => `Intercambiar ${from} por ${to}`,
      payment: (amount, to) => `Pagar ${amount} a ${to}`,
      createAccount: 'Crear una cuenta',
      activateWallet: 'Activa tu billetera',
      addAsset: (asset) => `Agrega ${asset} a tu billetera`,
      signIn: 'Confirma que eres tú',
    },
    signIn: {
      body: 'El proveedor de pagos necesita confirmar que esta cuenta es tuya antes de procesar tu orden.',
      noMoney: 'No se mueve dinero',
      nothingSent: 'No se envía nada',
    },
    earn: {
      deposit: 'Depositar',
      withdraw: 'Retirar',
      depositInto: (target) => `Depositar en ${target}`,
      withdrawFrom: (source) => `Retirar de ${source}`,
      depositAmount: (amount) => `Depositar ${amount}`,
      withdrawAmount: (amount) => `Retirar ${amount}`,
      fallbackName: 'Rendimientos',
      deposited: (amount, target, chain) => `Depositaste ${amount} en ${target}, en ${chain}`,
      withdrew: (amount, source, chain) => `Retiraste ${amount} de ${source}, en ${chain}`,
      depositedOn: (amount, chain) => `Depositaste ${amount} en ${chain}`,
      withdrewOn: (amount, chain) => `Retiraste ${amount} en ${chain}`,
    },
    yourWallet: 'Tu billetera',
    newAccount: 'Cuenta nueva',
    atLeast: 'al menos',
    feeSponsored: 'La app paga la comisión de red',
    feePaid: 'Tú pagas la comisión de red',
    feeFree: 'Gratis, la app lo cubre',
    leads: {
      activateWallet: 'Un solo paso. Solo se hace una vez.',
      addAsset: 'Para que tu billetera pueda recibirlo.',
      approve: 'Es un permiso para el siguiente paso. Todavía no se mueve dinero.',
      approveUpTo:
        'Es un permiso para esta transferencia y las siguientes, hasta este monto. Todavía no se mueve dinero y tu USDC sigue disponible.',
    },
    showDetails: 'Ver detalles',
    hideDetails: 'Ocultar detalles',
    chains: CHAIN_NAMES,
    rows: {
      description: 'Descripción',
      network: 'Red',
      from: 'Desde',
      to: 'Hacia',
      amount: 'Monto',
      receiveMin: 'Recibes al menos',
      sendMax: 'Envías como máximo',
      via: 'Vía',
      fee: 'Comisión de red',
      feeCovered: 'La cubre la app',
      feeWallet: 'La paga tu billetera',
      opportunity: 'Oportunidad',
      apy: 'APY después de comisiones',
      contract: 'Contrato',
      method: 'Método',
      asset: 'Activo',
      expiresIn: 'Vence en',
      rawTx: 'Transacción en bruto',
      txHash: 'Hash de la transacción',
      deliversTo: 'Entrega en',
      memo: 'Memo',
      amountBaseUnits: 'Monto (unidades mínimas del token)',
      call: (n) => `Llamada ${n}`,
    },
    viewOnExplorer: 'Ver en el explorador',
  },
  pt: {
    titles: {
      send: (amount) => `Enviar ${amount}`,
      bridge: (amount, chain) => `Mover ${amount} para ${chain}`,
      approveAmount: (amount) => `Permita mover ${amount}`,
      approveUpTo: (amount) => `Permita mover até ${amount}`,
      approveAll: (asset) => `Permita mover seus ${asset}`,
      swap: (from, to) => `Trocar ${from} por ${to}`,
      payment: (amount, to) => `Pagar ${amount} para ${to}`,
      createAccount: 'Criar uma conta',
      activateWallet: 'Ative sua carteira',
      addAsset: (asset) => `Adicione ${asset} à sua carteira`,
      signIn: 'Confirme que é você',
    },
    signIn: {
      body: 'O provedor de pagamentos precisa confirmar que esta conta é sua antes de processar seu pedido.',
      noMoney: 'Nenhum dinheiro se move',
      nothingSent: 'Nada é enviado',
    },
    earn: {
      deposit: 'Depositar',
      withdraw: 'Sacar',
      depositInto: (target) => `Depositar em ${target}`,
      withdrawFrom: (source) => `Sacar de ${source}`,
      depositAmount: (amount) => `Depositar ${amount}`,
      withdrawAmount: (amount) => `Sacar ${amount}`,
      fallbackName: 'Rendimentos',
      deposited: (amount, target, chain) => `Você depositou ${amount} em ${target}, na ${chain}`,
      withdrew: (amount, source, chain) => `Você sacou ${amount} de ${source}, na ${chain}`,
      depositedOn: (amount, chain) => `Você depositou ${amount} na ${chain}`,
      withdrewOn: (amount, chain) => `Você sacou ${amount} na ${chain}`,
    },
    yourWallet: 'Sua carteira',
    newAccount: 'Conta nova',
    atLeast: 'pelo menos',
    feeSponsored: 'O app paga a taxa de rede',
    feePaid: 'Você paga a taxa de rede',
    feeFree: 'Grátis, o app cobre',
    leads: {
      activateWallet: 'Um passo só, feito uma única vez.',
      addAsset: 'Para que sua carteira possa recebê-lo.',
      approve: 'É uma permissão para o próximo passo. Nenhum dinheiro se move ainda.',
      approveUpTo:
        'É uma permissão para esta transferência e as próximas, até este valor. Nenhum dinheiro se move ainda, e o seu USDC continua disponível.',
    },
    showDetails: 'Ver detalhes',
    hideDetails: 'Ocultar detalhes',
    chains: CHAIN_NAMES,
    rows: {
      description: 'Descrição',
      network: 'Rede',
      from: 'De',
      to: 'Para',
      amount: 'Valor',
      receiveMin: 'Recebe pelo menos',
      sendMax: 'Envia no máximo',
      via: 'Via',
      fee: 'Taxa de rede',
      feeCovered: 'Coberta pelo app',
      feeWallet: 'Paga pela sua carteira',
      opportunity: 'Oportunidade',
      apy: 'APY após taxas',
      contract: 'Contrato',
      method: 'Método',
      asset: 'Ativo',
      expiresIn: 'Expira em',
      rawTx: 'Transação bruta',
      txHash: 'Hash da transação',
      deliversTo: 'Entrega em',
      memo: 'Memo',
      amountBaseUnits: 'Valor (unidades mínimas do token)',
      call: (n) => `Chamada ${n}`,
    },
    viewOnExplorer: 'Ver no explorador',
  },
};
