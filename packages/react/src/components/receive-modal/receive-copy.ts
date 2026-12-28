import type { PollarLanguage } from '@pollar/core';

export const RECEIVE_COPY: Record<
  PollarLanguage,
  {
    title: string;
    close: string;
    network: string;
    locked: string;
    setupRecovery: string;
    signInLocked: string;
    addSignIn: string;
    wallet: string;
    networkBadge: string;
    qrTitle: string;
    copyAddress: string;
    copied: string;
    copy: string;
    onlySend: string;
    noWallet: string;
    evmLabel: string;
    copyEvmAddress: string;
    evmHintLabel: string;
    evmHint: string;
  }
> = {
  en: {
    title: 'Receive',
    close: 'Close',
    network: 'Network',
    locked:
      'Set up a way to recover this wallet before receiving funds. Without one, losing this device means losing whatever you receive, and nobody can get it back.',
    setupRecovery: 'Set up recovery',
    signInLocked:
      'You sign in with one passkey only. Add another way in, such as your email, before receiving funds: if you lose the passkey, you could not get back to this account.',
    addSignIn: 'Add a way to sign in',
    wallet: 'wallet',
    networkBadge: '{chain} network',
    qrTitle: '{chain} wallet QR code',
    copyAddress: 'Copy address',
    copied: 'Copied',
    copy: 'Copy',
    onlySend: 'Only send {chain} assets to this address',
    noWallet: 'No wallet connected.',
    evmLabel: 'EVM',
    copyEvmAddress: 'Copy EVM address',
    evmHintLabel: 'What is the EVM address?',
    evmHint:
      'The same account, written the way MetaMask and other EVM wallets expect it. Use it when the sender cannot enter a 0.0.N account id.',
  },
  es: {
    title: 'Recibir',
    close: 'Cerrar',
    network: 'Red',
    locked:
      'Configura una forma de recuperar esta billetera antes de recibir fondos. Sin ella, si pierdes este dispositivo pierdes todo lo que recibas, y nadie podrá recuperarlo.',
    setupRecovery: 'Configurar recuperación',
    signInLocked:
      'Entras solo con una passkey. Agrega otra forma de entrar, como tu correo, antes de recibir fondos: si pierdes la passkey, no podrías volver a esta cuenta.',
    addSignIn: 'Agregar una forma de entrar',
    wallet: 'billetera',
    networkBadge: 'Red {chain}',
    qrTitle: 'Código QR de la billetera de {chain}',
    copyAddress: 'Copiar dirección',
    copied: 'Copiado',
    copy: 'Copiar',
    onlySend: 'Envía solo activos de {chain} a esta dirección',
    noWallet: 'No hay ninguna billetera conectada.',
    evmLabel: 'EVM',
    copyEvmAddress: 'Copiar dirección EVM',
    evmHintLabel: '¿Qué es la dirección EVM?',
    evmHint:
      'La misma cuenta, escrita como la esperan MetaMask y otras billeteras EVM. Úsala cuando quien envía no puede ingresar un id de cuenta 0.0.N.',
  },
  pt: {
    title: 'Receber',
    close: 'Fechar',
    network: 'Rede',
    locked:
      'Configure uma forma de recuperar esta carteira antes de receber fundos. Sem ela, perder este dispositivo significa perder tudo o que você receber, e ninguém poderá recuperar.',
    setupRecovery: 'Configurar recuperação',
    signInLocked:
      'Você entra só com uma passkey. Adicione outra forma de entrar, como seu e-mail, antes de receber fundos: se perder a passkey, você não conseguiria voltar a esta conta.',
    addSignIn: 'Adicionar uma forma de entrar',
    wallet: 'carteira',
    networkBadge: 'Rede {chain}',
    qrTitle: 'QR code da carteira {chain}',
    copyAddress: 'Copiar endereço',
    copied: 'Copiado',
    copy: 'Copiar',
    onlySend: 'Envie apenas ativos da rede {chain} para este endereço',
    noWallet: 'Nenhuma carteira conectada.',
    evmLabel: 'EVM',
    copyEvmAddress: 'Copiar endereço EVM',
    evmHintLabel: 'O que é o endereço EVM?',
    evmHint:
      'A mesma conta, escrita como a MetaMask e outras carteiras EVM esperam. Use quando quem envia não consegue informar um id de conta 0.0.N.',
  },
};
