import type { PollarLanguage } from '@pollar/core';

export const RECEIVE_COPY: Record<
  PollarLanguage,
  {
    title: string;
    close: string;
    network: string;
    locked: string;
    setupRecovery: string;
    wallet: string;
    networkBadge: string;
    qrTitle: string;
    copyAddress: string;
    copied: string;
    copy: string;
    onlySend: string;
    fundingTitle: string;
    fundingHint: string;
    swap: string;
    bridgeBnb: string;
    bridgeOptimism: string;
    bridge: string;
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
    wallet: 'wallet',
    networkBadge: '{chain} network',
    qrTitle: '{chain} wallet QR code',
    copyAddress: 'Copy address',
    copied: 'Copied',
    copy: 'Copy',
    onlySend: 'Only send {chain} assets to this address',
    fundingTitle: 'Get Polygon USDC from another wallet',
    fundingHint:
      'Use your other wallet on Bitpont. Check the recipient and network. If the USDC lands in that wallet, send it separately to the Polygon address above. Keep POL for gas. Bitpont may earn fees.',
    swap: 'Swap POL for USDC on Polygon',
    bridgeBnb: 'Bridge Binance-Peg USDC from BNB Smart Chain to Polygon',
    bridgeOptimism: 'Bridge USDC from Optimism to Polygon',
    bridge: 'Bridge USDC from Base to Polygon',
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
    wallet: 'billetera',
    networkBadge: 'Red {chain}',
    qrTitle: 'Código QR de la billetera de {chain}',
    copyAddress: 'Copiar dirección',
    copied: 'Copiado',
    copy: 'Copiar',
    onlySend: 'Envía solo activos de {chain} a esta dirección',
    fundingTitle: 'Obtener USDC en Polygon desde otra billetera',
    fundingHint:
      'Usa tu otra billetera en Bitpont. Verifica el destinatario y la red. Si recibes USDC en esa billetera, envíalos por separado a la dirección de Polygon de arriba. Reserva POL para el gas. Bitpont puede cobrar comisiones.',
    swap: 'Cambiar POL por USDC en Polygon',
    bridgeBnb: 'Transferir Binance-Peg USDC de BNB Smart Chain a Polygon',
    bridgeOptimism: 'Transferir USDC de Optimism a Polygon',
    bridge: 'Transferir USDC de Base a Polygon',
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
    wallet: 'carteira',
    networkBadge: 'Rede {chain}',
    qrTitle: 'QR code da carteira {chain}',
    copyAddress: 'Copiar endereço',
    copied: 'Copiado',
    copy: 'Copiar',
    onlySend: 'Envie apenas ativos da rede {chain} para este endereço',
    fundingTitle: 'Obter USDC na Polygon com outra carteira',
    fundingHint:
      'Use sua outra carteira na Bitpont. Confira o destinatário e a rede. Se receber USDC nessa carteira, envie os fundos separadamente para o endereço da Polygon acima. Reserve POL para o gás. A Bitpont pode receber taxas.',
    swap: 'Trocar POL por USDC na Polygon',
    bridgeBnb: 'Transferir Binance-Peg USDC da BNB Smart Chain para a Polygon',
    bridgeOptimism: 'Transferir USDC de Optimism para a Polygon',
    bridge: 'Transferir USDC da Base para a Polygon',
    noWallet: 'Nenhuma carteira conectada.',
    evmLabel: 'EVM',
    copyEvmAddress: 'Copiar endereço EVM',
    evmHintLabel: 'O que é o endereço EVM?',
    evmHint:
      'A mesma conta, escrita como a MetaMask e outras carteiras EVM esperam. Use quando quem envia não consegue informar um id de conta 0.0.N.',
  },
};
