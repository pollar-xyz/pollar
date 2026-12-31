import type { PollarLanguage } from '@pollar/core';

export const SIGN_IN_METHODS_COPY: Record<
  PollarLanguage,
  {
    title: string;
    subtitle: string;
    close: string;
    loading: string;
    remove: (method: string) => string;
    addPasskey: string;
    addEmail: string;
    addProvider: (name: string) => string;
    emailPlaceholder: string;
    sendCode: string;
    codePlaceholder: (email: string) => string;
    confirm: string;
    cancelled: string;
    failed: string;
    signs: string;
    signWithIt: string;
    signWithClick: string;
    setupNote: string;
    lostPasskey: string;
    lostPasskeyNote: (email: string) => string;
    addedOn: (date: string) => string;
    names: Record<'email' | 'google' | 'github' | 'oidc' | 'wallet' | 'passkey', string>;
  }
> = {
  en: {
    title: 'Ways to sign in',
    subtitle: 'Any of these opens this same account and its wallets.',
    close: 'Close',
    loading: 'Loading…',
    remove: (method) => `Remove ${method}`,
    addPasskey: 'Add a passkey',
    addEmail: 'Add an email',
    addProvider: (name) => `Add ${name}`,
    emailPlaceholder: 'you@email.com',
    sendCode: 'Send code',
    codePlaceholder: (email) => `Code sent to ${email}`,
    confirm: 'Confirm',
    cancelled: 'The passkey was not created. Try again when you are ready.',
    failed: 'Something went wrong. Please try again.',
    signs: 'Signs your transactions',
    signWithIt: 'Sign with it',
    signWithClick: 'Go back to signing with a click',
    setupNote: 'This app needs a passkey to sign. Add one to continue.',
    lostPasskey: 'I lost my passkey',
    lostPasskeyNote: (email) => `We will email a code to ${email}. With it you go back to signing with a click.`,
    addedOn: (date) => `Added on ${date}`,
    names: { email: 'Email', google: 'Google', github: 'GitHub', oidc: 'Single sign-on', wallet: 'Wallet', passkey: 'Passkey' },
  },
  es: {
    title: 'Formas de entrar',
    subtitle: 'Cualquiera de ellas abre esta misma cuenta y sus billeteras.',
    close: 'Cerrar',
    loading: 'Cargando…',
    remove: (method) => `Quitar ${method}`,
    addPasskey: 'Agregar una passkey',
    addEmail: 'Agregar un correo',
    addProvider: (name) => `Agregar ${name}`,
    emailPlaceholder: 'tu@correo.com',
    sendCode: 'Enviar código',
    codePlaceholder: (email) => `Código enviado a ${email}`,
    confirm: 'Confirmar',
    cancelled: 'No se creó la passkey. Intenta de nuevo cuando quieras.',
    failed: 'Algo salió mal. Intenta de nuevo.',
    signs: 'Firma tus transacciones',
    signWithIt: 'Firmar con ella',
    signWithClick: 'Volver a firmar con un clic',
    setupNote: 'Esta app necesita una passkey para firmar. Agrega una para continuar.',
    lostPasskey: 'Perdí mi passkey',
    lostPasskeyNote: (email) => `Enviaremos un código a ${email}. Con él vuelves a firmar con un clic.`,
    addedOn: (date) => `Agregado el ${date}`,
    names: {
      email: 'Correo',
      google: 'Google',
      github: 'GitHub',
      oidc: 'Inicio de sesión único',
      wallet: 'Billetera',
      passkey: 'Passkey',
    },
  },
  pt: {
    title: 'Formas de entrar',
    subtitle: 'Qualquer uma delas abre esta mesma conta e suas carteiras.',
    close: 'Fechar',
    loading: 'Carregando…',
    remove: (method) => `Remover ${method}`,
    addPasskey: 'Adicionar uma passkey',
    addEmail: 'Adicionar um e-mail',
    addProvider: (name) => `Adicionar ${name}`,
    emailPlaceholder: 'voce@email.com',
    sendCode: 'Enviar código',
    codePlaceholder: (email) => `Código enviado para ${email}`,
    confirm: 'Confirmar',
    cancelled: 'A passkey não foi criada. Tente de novo quando quiser.',
    failed: 'Algo deu errado. Tente novamente.',
    signs: 'Assina suas transações',
    signWithIt: 'Assinar com ela',
    signWithClick: 'Voltar a assinar com um clique',
    setupNote: 'Este app precisa de uma passkey para assinar. Adicione uma para continuar.',
    lostPasskey: 'Perdi minha passkey',
    lostPasskeyNote: (email) => `Enviaremos um código para ${email}. Com ele você volta a assinar com um clique.`,
    addedOn: (date) => `Adicionado em ${date}`,
    names: { email: 'E-mail', google: 'Google', github: 'GitHub', oidc: 'Login único', wallet: 'Carteira', passkey: 'Passkey' },
  },
};
