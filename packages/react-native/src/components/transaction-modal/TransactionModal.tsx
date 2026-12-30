import type { WalletChain } from '@pollar/core';
import React, { useState } from 'react';
import { View, StyleSheet, TouchableWithoutFeedback } from 'react-native';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import { confirmedByClick, useInlineConfirmation } from '../../useInlineConfirmation';
import { chainOfTxHash, explorerTxUrl } from '../explorer';
import { TransactionModalTemplate } from './TransactionModalUI';

interface TransactionModalProps {
  onClose: () => void;
}

export function TransactionModal({ onClose }: TransactionModalProps) {
  const { getClient, styles, transaction, network, walletType, copyText } = usePollar();
  const { theme = 'light', accentColor = '#005DB4' } = styles;
  const language = useModalLanguage();

  // The signature's yes is asked here, under the review, not in a prompt over the modal.
  const confirmation = useInlineConfirmation(true);
  const [showXdr, setShowXdr] = useState(false);

  const hash = transaction.step === 'success' ? transaction.hash : null;
  const buildData = 'buildData' in transaction ? transaction.buildData : null;
  const explorerNetwork = buildData?.summary.network?.toLowerCase().includes('testnet')
    ? 'testnet'
    : buildData
      ? 'public'
      : network === 'testnet'
        ? 'testnet'
        : 'public';
  // A transaction that ran without a build (a send on another chain) carries only its hash: the chain is read from it.
  const builtChain = (buildData as { chain?: WalletChain } | null)?.chain;
  const explorerUrl = hash
    ? explorerTxUrl(builtChain ?? chainOfTxHash(hash), hash, explorerNetwork === 'testnet' ? 'testnet' : 'mainnet')
    : null;

  function signAndSend(unsignedXdr: string | undefined) {
    const client = getClient();
    return confirmedByClick(client, unsignedXdr, () => client.signAndSubmitTx(unsignedXdr));
  }

  function handleSignAndSend() {
    if (transaction.step === 'built') {
      void signAndSend(transaction.buildData.unsignedXdr);
    }
  }

  async function handleRetry() {
    if (transaction.step === 'error' && transaction.buildData) {
      await signAndSend(transaction.buildData.unsignedXdr);
    }
  }

  return (
    <TouchableWithoutFeedback>
      <View style={stylesUI.overlay}>
        <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
          <View style={stylesUI.modalWrapper}>
            <TransactionModalTemplate
              theme={theme}
              accentColor={accentColor}
              transaction={transaction}
              showXdr={showXdr}
              explorerUrl={explorerUrl}
              walletType={walletType}
              onClose={onClose}
              onSignAndSend={handleSignAndSend}
              onToggleXdr={() => setShowXdr((v) => !v)}
              copyText={copyText}
              onRetry={handleRetry}
              language={language}
              confirmation={confirmation}
              network={network}
            />
          </View>
        </TouchableWithoutFeedback>
      </View>
    </TouchableWithoutFeedback>
  );
}

const stylesUI = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    zIndex: 50,
  },
  modalWrapper: {
    width: '100%',
    maxWidth: 400,
  },
});
