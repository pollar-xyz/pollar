import { startBackoffPoll } from '@pollar/core';
import React, { useEffect } from 'react';
import { View, StyleSheet, TouchableWithoutFeedback } from 'react-native';
import { usePollar } from '../../context';
import { useModalLanguage } from '../../language';
import { WalletBalanceModalTemplate } from './WalletBalanceModalUI';

export interface WalletBalanceModalProps {
  onClose: () => void;
}

export function WalletBalanceModal({ onClose }: WalletBalanceModalProps) {
  const { styles, walletBalance, refreshBalance, config } = usePollar();
  const { theme = 'light', accentColor = '#005DB4' } = styles;
  const language = useModalLanguage();

  useEffect(() => {
    void refreshBalance().catch(() => undefined);
    return startBackoffPoll(async () => refreshBalance(), 10_000);
  }, []);

  return (
    <TouchableWithoutFeedback onPress={onClose}>
      <View style={stylesUI.overlay}>
        <TouchableWithoutFeedback onPress={(e) => e.stopPropagation()}>
          <View style={stylesUI.modalWrapper}>
            <WalletBalanceModalTemplate
              theme={theme}
              accentColor={accentColor}
              walletBalance={walletBalance}
              appName={config.application?.name ?? 'Pollar'}
              onClose={onClose}
              onRefresh={() => void refreshBalance().catch(() => undefined)}
              language={language}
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
