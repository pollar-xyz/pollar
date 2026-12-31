import type { PollarLanguage } from '@pollar/core';

export const CONFIRM_COPY: Record<
  PollarLanguage,
  {
    whyTitle: string;
    whyBody: string;
    cancelAction: string;
    confirm: string;
    /** For a user who signs with a passkey: the button opens its prompt. */
    confirmWithPasskey: string;
    activateWallet: string;
    close: string;
    closeTitle: string;
    closeBody: string;
    backToSign: string;
    closeAndCancel: string;
    transaction: string;
    /** Under the title of a message signature: what signing it means. */
    messageLead: string;
    /** Under the title of a recovery phrase export: what showing it means. */
    exportLead: string;
    operations: Record<string, string>;
  }
> = {
  en: {
    whyTitle: 'Why am I seeing this?',
    whyBody: 'The app asks you to sign this with your wallet. Nothing is signed until you confirm.',
    cancelAction: 'Cancel this action',
    confirm: 'Confirm',
    confirmWithPasskey: 'Confirm with passkey',
    activateWallet: 'Activate wallet',
    close: 'Close',
    closeTitle: 'Close without signing?',
    closeBody: "If you close, the app's action is canceled.",
    backToSign: 'Go back and sign',
    closeAndCancel: 'Close and cancel',
    transaction: 'Transaction',
    messageLead: 'The app asks your wallet to sign this message. Sign it only if you know what it is for.',
    exportLead:
      'Anyone who sees the recovery phrase controls this wallet and everything in it. Show it only where nobody else can see your screen.',
    operations: {
      sign_message: 'Sign a message',
      export_wallet: 'Show the recovery phrase',
      payment: 'Send',
      fund_card: 'Fund card',
      path_payment_strict_send: 'Swap',
      change_trust: 'Add asset',
      create_account: 'Create account',
      invoke_contract: 'Contract call',
      transfer: 'Authorize payment',
      manage_data: 'Manage data',
      earn_deposit: 'Deposit',
      earn_withdraw: 'Withdraw',
      program_call: 'Program call',
      swap: 'Swap',
      cctp_burn: 'Move USDC',
      ramp_payment: 'Ramp payment',
      evm_delegation: 'Enable atomic transactions',
      soroban_auth: 'Authorize a contract call',
      provider_sign_in: "Confirm it's you",
      sep10: "Confirm it's you",
    },
  },
  es: {
    whyTitle: '¿Por qué ves esto?',
    whyBody: 'La app te pide firmar esto con tu billetera. No se firma nada hasta que confirmes.',
    cancelAction: 'Cancelar esta acción',
    confirm: 'Confirmar',
    confirmWithPasskey: 'Confirmar con passkey',
    activateWallet: 'Activar billetera',
    close: 'Cerrar',
    closeTitle: '¿Cerrar sin firmar?',
    closeBody: 'Si cierras, la acción de la app se cancela.',
    backToSign: 'Volver y firmar',
    closeAndCancel: 'Cerrar y cancelar',
    transaction: 'Transacción',
    messageLead: 'La app le pide a tu billetera firmar este mensaje. Fírmalo solo si sabes para qué es.',
    exportLead:
      'Quien vea la frase de recuperación controla esta billetera y todo lo que tiene. Muéstrala solo donde nadie más pueda ver tu pantalla.',
    operations: {
      sign_message: 'Firmar un mensaje',
      export_wallet: 'Mostrar la frase de recuperación',
      payment: 'Enviar',
      fund_card: 'Fondear tarjeta',
      path_payment_strict_send: 'Intercambiar',
      change_trust: 'Agregar activo',
      create_account: 'Crear cuenta',
      invoke_contract: 'Llamada a contrato',
      transfer: 'Autorizar pago',
      manage_data: 'Gestionar datos',
      earn_deposit: 'Depositar',
      earn_withdraw: 'Retirar',
      program_call: 'Llamada a un programa',
      swap: 'Intercambiar',
      cctp_burn: 'Mover USDC',
      ramp_payment: 'Pago de rampa',
      evm_delegation: 'Activar transacciones atómicas',
      soroban_auth: 'Autorizar una llamada a contrato',
      provider_sign_in: 'Confirma que eres tú',
      sep10: 'Confirma que eres tú',
    },
  },
  pt: {
    whyTitle: 'Por que estou vendo isto?',
    whyBody: 'O app pede que você assine isto com sua carteira. Nada é assinado até você confirmar.',
    cancelAction: 'Cancelar esta ação',
    confirm: 'Confirmar',
    confirmWithPasskey: 'Confirmar com passkey',
    activateWallet: 'Ativar carteira',
    close: 'Fechar',
    closeTitle: 'Fechar sem assinar?',
    closeBody: 'Se você fechar, a ação do app é cancelada.',
    backToSign: 'Voltar e assinar',
    closeAndCancel: 'Fechar e cancelar',
    transaction: 'Transação',
    messageLead: 'O app pede que sua carteira assine esta mensagem. Assine só se souber para que serve.',
    exportLead:
      'Quem vir a frase de recuperação controla esta carteira e tudo o que há nela. Mostre-a só onde ninguém mais possa ver sua tela.',
    operations: {
      sign_message: 'Assinar uma mensagem',
      export_wallet: 'Mostrar a frase de recuperação',
      payment: 'Enviar',
      fund_card: 'Carregar cartão',
      path_payment_strict_send: 'Trocar',
      change_trust: 'Adicionar ativo',
      create_account: 'Criar conta',
      invoke_contract: 'Chamada de contrato',
      transfer: 'Autorizar pagamento',
      manage_data: 'Gerenciar dados',
      earn_deposit: 'Depositar',
      earn_withdraw: 'Sacar',
      program_call: 'Chamada de programa',
      swap: 'Trocar',
      cctp_burn: 'Mover USDC',
      ramp_payment: 'Pagamento de rampa',
      evm_delegation: 'Ativar transações atômicas',
      soroban_auth: 'Autorizar uma chamada de contrato',
      provider_sign_in: 'Confirme que é você',
      sep10: 'Confirme que é você',
    },
  },
};
