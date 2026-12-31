import type { FormLanguage } from '../requirement-form-modal/form-fields';

type RegistryCopy = Record<
  | 'title'
  | 'intro'
  | 'givenNames'
  | 'surname1'
  | 'surname2'
  | 'birthdate'
  | 'documentNumber'
  | 'complement'
  | 'submit'
  | 'submitting'
  | 'close'
  | 'back'
  | 'approved'
  | 'review'
  | 'notApplicable'
  | 'notApplicablePassport'
  | 'notApplicableForeign'
  | 'notApplicableMissing'
  | 'verifyWithCi'
  | 'verifyAgain'
  | 'identityRequired'
  | 'nameMismatch'
  | 'rejected'
  | 'loadError'
  | 'submitError'
  | 'registryDown'
  | 'step',
  string
>;

export const REGISTRY_COPY: Record<FormLanguage, RegistryCopy> = {
  en: {
    title: 'Confirm your details',
    intro:
      "We check these details with SEGIP, Bolivia's civil registry. They come from your verified document: you can only adjust how your surnames are split and your ID complement.",
    givenNames: 'Names',
    surname1: 'First surname',
    surname2: 'Second surname',
    birthdate: 'Date of birth',
    documentNumber: 'ID number',
    complement: 'Complement (if your ID has one)',
    submit: 'Confirm',
    submitting: 'Checking…',
    close: 'Close',
    back: 'Back',
    approved: 'Your details were confirmed.',
    review: 'Your details are being reviewed. You can continue once they are confirmed.',
    notApplicable:
      'This check is only for Bolivian ID cards (CI). Your verified document is not one, so this route is not available.',
    notApplicablePassport: 'This check is only for Bolivian ID cards (CI), and your verified document is a passport.',
    notApplicableForeign: 'This check is only for Bolivian ID cards (CI), and your verified document is from another country.',
    notApplicableMissing: 'We could not read your name or date of birth from your verified document.',
    verifyWithCi: 'Verify with my CI',
    verifyAgain: 'Verify again',
    identityRequired: 'Verify your identity first.',
    nameMismatch: 'Both surnames together must read as on your document: {full}.',
    rejected: 'The registry did not confirm: {fields}. Check how they are written and try again.',
    loadError: 'Could not load your details. Please try again.',
    submitError: 'Could not check your details. Please try again.',
    registryDown: 'The civil registry is not responding right now. Please try again in a few minutes.',
    step: 'Step {n} of {total}',
  },
  es: {
    title: 'Confirma tus datos',
    intro:
      'Validamos estos datos con el SEGIP, el registro civil de Bolivia. Vienen de tu documento verificado: solo puedes ajustar cómo se separan tus apellidos y el complemento de tu CI.',
    givenNames: 'Nombres',
    surname1: 'Primer apellido',
    surname2: 'Segundo apellido',
    birthdate: 'Fecha de nacimiento',
    documentNumber: 'Número de CI',
    complement: 'Complemento (si tu CI lo tiene)',
    submit: 'Confirmar',
    submitting: 'Validando…',
    close: 'Cerrar',
    back: 'Volver',
    approved: 'Tus datos fueron confirmados.',
    review: 'Tus datos están en revisión. Podrás continuar cuando se confirmen.',
    notApplicable:
      'Esta validación es solo para cédulas bolivianas (CI). Tu documento verificado no lo es, así que esta ruta no está disponible.',
    notApplicablePassport: 'Esta validación es solo para cédulas bolivianas (CI) y tu documento verificado es un pasaporte.',
    notApplicableForeign: 'Esta validación es solo para cédulas bolivianas (CI) y tu documento verificado es de otro país.',
    notApplicableMissing: 'No pudimos leer tu nombre o tu fecha de nacimiento en tu documento verificado.',
    verifyWithCi: 'Verificar con mi CI',
    verifyAgain: 'Verificar de nuevo',
    identityRequired: 'Primero verifica tu identidad.',
    nameMismatch: 'Los dos apellidos juntos deben leerse como en tu documento: {full}.',
    rejected: 'El registro no confirmó: {fields}. Revisa cómo están escritos e intenta de nuevo.',
    loadError: 'No se pudieron cargar tus datos. Intenta de nuevo.',
    submitError: 'No se pudieron validar tus datos. Intenta de nuevo.',
    registryDown: 'El registro civil no responde en este momento. Intenta de nuevo en unos minutos.',
    step: 'Paso {n} de {total}',
  },
  pt: {
    title: 'Confirme seus dados',
    intro:
      'Validamos estes dados com o SEGIP, o registro civil da Bolívia. Eles vêm do seu documento verificado: você só pode ajustar como seus sobrenomes são separados e o complemento do seu CI.',
    givenNames: 'Nomes',
    surname1: 'Primeiro sobrenome',
    surname2: 'Segundo sobrenome',
    birthdate: 'Data de nascimento',
    documentNumber: 'Número do CI',
    complement: 'Complemento (se o seu CI tiver)',
    submit: 'Confirmar',
    submitting: 'Validando…',
    close: 'Fechar',
    back: 'Voltar',
    approved: 'Seus dados foram confirmados.',
    review: 'Seus dados estão em análise. Você poderá continuar quando forem confirmados.',
    notApplicable:
      'Esta validação é só para carteiras de identidade bolivianas (CI). Seu documento verificado não é uma, então esta rota não está disponível.',
    notApplicablePassport:
      'Esta validação é só para carteiras de identidade bolivianas (CI) e seu documento verificado é um passaporte.',
    notApplicableForeign:
      'Esta validação é só para carteiras de identidade bolivianas (CI) e seu documento verificado é de outro país.',
    notApplicableMissing: 'Não conseguimos ler seu nome ou sua data de nascimento no seu documento verificado.',
    verifyWithCi: 'Verificar com minha CI',
    verifyAgain: 'Verificar de novo',
    identityRequired: 'Primeiro verifique sua identidade.',
    nameMismatch: 'Os dois sobrenomes juntos devem ficar como no seu documento: {full}.',
    rejected: 'O registro não confirmou: {fields}. Verifique como estão escritos e tente novamente.',
    loadError: 'Não foi possível carregar seus dados. Tente novamente.',
    submitError: 'Não foi possível validar seus dados. Tente novamente.',
    registryDown: 'O registro civil não está respondendo agora. Tente novamente em alguns minutos.',
    step: 'Passo {n} de {total}',
  },
};

type RegistrationCopy = Record<
  | 'title'
  | 'intro'
  | 'consent'
  | 'submit'
  | 'submitting'
  | 'close'
  | 'back'
  | 'notReady'
  | 'missing'
  | 'invalid'
  | 'fix'
  | 'incomplete'
  | 'providerDown'
  | 'ipNotSupported'
  | 'emailTaken'
  | 'loadError'
  | 'submitError'
  | 'consentChanged'
  | 'step'
  | 'terms',
  string
>;

export const REGISTRATION_COPY: Record<FormLanguage, RegistrationCopy> = {
  en: {
    title: 'Register with the payment provider',
    intro: 'To use this route, the provider registers you as its customer. These details will be sent to it:',
    consent: 'I agree to share these details with the provider.',
    submit: 'Register',
    submitting: 'Registering…',
    close: 'Close',
    back: 'Back',
    notReady: 'Complete the previous steps first.',
    missing: 'Some details are missing: {fields}.',
    invalid: 'Some details need to be corrected: {fields}.',
    fix: 'Review my details',
    incomplete: 'Your registration with the provider did not finish. Register again to complete it.',
    providerDown: 'The provider is not responding right now. Please try again in a few minutes.',
    ipNotSupported: 'We could not verify your connection with the provider. Please try again in a few minutes.',
    emailTaken:
      'This email is already registered with the provider through another app. Use a different email to register here.',
    loadError: 'Could not load the registration. Please try again.',
    submitError: 'Could not register you. Please try again.',
    consentChanged: 'What this registration shares changed. Review the list and accept again.',
    step: 'Step {n} of {total}',
    terms: "Read the provider's terms of service",
  },
  es: {
    title: 'Registro con el proveedor de pagos',
    intro: 'Para usar esta ruta, el proveedor te registra como su cliente. Se le enviarán estos datos:',
    consent: 'Acepto compartir estos datos con el proveedor.',
    submit: 'Registrarme',
    submitting: 'Registrando…',
    close: 'Cerrar',
    back: 'Volver',
    notReady: 'Primero completa los pasos anteriores.',
    missing: 'Faltan algunos datos: {fields}.',
    invalid: 'Hay datos que corregir: {fields}.',
    fix: 'Revisar mis datos',
    incomplete: 'Tu registro con el proveedor no se completó. Regístrate de nuevo para terminarlo.',
    providerDown: 'El proveedor no responde en este momento. Intenta de nuevo en unos minutos.',
    ipNotSupported: 'No pudimos verificar tu conexión con el proveedor. Intenta de nuevo en unos minutos.',
    emailTaken: 'Este email ya está registrado con el proveedor desde otra app. Usa otro email para registrarte aquí.',
    loadError: 'No se pudo cargar el registro. Intenta de nuevo.',
    submitError: 'No se pudo completar el registro. Intenta de nuevo.',
    consentChanged: 'Los datos que comparte este registro cambiaron. Revisa la lista y acepta de nuevo.',
    step: 'Paso {n} de {total}',
    terms: 'Leer los términos de servicio del proveedor',
  },
  pt: {
    title: 'Cadastro no provedor de pagamentos',
    intro: 'Para usar esta rota, o provedor cadastra você como cliente. Estes dados serão enviados a ele:',
    consent: 'Concordo em compartilhar estes dados com o provedor.',
    submit: 'Cadastrar-me',
    submitting: 'Cadastrando…',
    close: 'Fechar',
    back: 'Voltar',
    notReady: 'Primeiro conclua os passos anteriores.',
    missing: 'Faltam alguns dados: {fields}.',
    invalid: 'Há dados para corrigir: {fields}.',
    fix: 'Revisar meus dados',
    incomplete: 'Seu cadastro no provedor não foi concluído. Cadastre-se novamente para terminá-lo.',
    providerDown: 'O provedor não está respondendo agora. Tente novamente em alguns minutos.',
    ipNotSupported: 'Não conseguimos verificar sua conexão com o provedor. Tente novamente em alguns minutos.',
    emailTaken: 'Este email já está cadastrado no provedor por outro app. Use outro email para se cadastrar aqui.',
    loadError: 'Não foi possível carregar o cadastro. Tente novamente.',
    submitError: 'Não foi possível concluir o cadastro. Tente novamente.',
    consentChanged: 'Os dados que este cadastro compartilha mudaram. Revise a lista e aceite novamente.',
    step: 'Passo {n} de {total}',
    terms: 'Ler os termos de serviço do provedor',
  },
};

/** The fields a registration shares, by the key the server lists them with. */
export const SHARED_FIELD_LABELS: Record<FormLanguage, Record<string, string>> = {
  en: {
    name: 'Names',
    lastname: 'Surnames',
    document_type: 'Document type',
    document_number: 'Document number',
    country: 'Country',
    state_of_residence: 'Department of residence',
    economic_activity: 'Economic activity',
    source_of_funds: 'Source of funds',
    destination_of_funds: 'Use of funds',
    income_level: 'Income level',
    doc_provider_id: 'SEGIP validation',
    first_name: 'First name',
    last_name: 'Last name',
    email: 'Email',
    birth_date: 'Date of birth',
    document_country: 'Document country',
    phone_country_code: 'Phone country code',
    phone_number: 'Phone number',
    occupation: 'Occupation',
    annual_salary: 'Annual income',
    account_purpose: 'Purpose of the card',
    expected_monthly_volume: 'Expected monthly spend',
    address_line1: 'Street address',
    address_line2: 'Address line 2',
    city: 'City',
    region: 'State or province',
    postal_code: 'Postal code',
    country_code: 'Country of residence',
  },
  es: {
    name: 'Nombres',
    lastname: 'Apellidos',
    document_type: 'Tipo de documento',
    document_number: 'Número de documento',
    country: 'País',
    state_of_residence: 'Departamento de residencia',
    economic_activity: 'Actividad económica',
    source_of_funds: 'Origen de los fondos',
    destination_of_funds: 'Destino de los fondos',
    income_level: 'Nivel de ingresos',
    doc_provider_id: 'Validación SEGIP',
    first_name: 'Nombres',
    last_name: 'Apellidos',
    email: 'Correo electrónico',
    birth_date: 'Fecha de nacimiento',
    document_country: 'País del documento',
    phone_country_code: 'Código de país del teléfono',
    phone_number: 'Teléfono',
    occupation: 'Ocupación',
    annual_salary: 'Ingreso anual',
    account_purpose: 'Uso de la tarjeta',
    expected_monthly_volume: 'Gasto mensual esperado',
    address_line1: 'Dirección',
    address_line2: 'Dirección (línea 2)',
    city: 'Ciudad',
    region: 'Estado o provincia',
    postal_code: 'Código postal',
    country_code: 'País de residencia',
  },
  pt: {
    name: 'Nomes',
    lastname: 'Sobrenomes',
    document_type: 'Tipo de documento',
    document_number: 'Número do documento',
    country: 'País',
    state_of_residence: 'Departamento de residência',
    economic_activity: 'Atividade econômica',
    source_of_funds: 'Origem dos fundos',
    destination_of_funds: 'Destino dos fundos',
    income_level: 'Nível de renda',
    doc_provider_id: 'Validação SEGIP',
    first_name: 'Nome',
    last_name: 'Sobrenome',
    email: 'Email',
    birth_date: 'Data de nascimento',
    document_country: 'País do documento',
    phone_country_code: 'Código do país do telefone',
    phone_number: 'Telefone',
    occupation: 'Ocupação',
    annual_salary: 'Renda anual',
    account_purpose: 'Uso do cartão',
    expected_monthly_volume: 'Gasto mensal esperado',
    address_line1: 'Endereço',
    address_line2: 'Complemento do endereço',
    city: 'Cidade',
    region: 'Estado ou província',
    postal_code: 'CEP / código postal',
    country_code: 'País de residência',
  },
};

export const errorCode = (error: unknown) =>
  typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? error.code : null;

/** The `body` a thrown API error carries, when it has one. */
const errorBody = (error: unknown): object | undefined => {
  const body = typeof error === 'object' && error !== null && 'body' in error ? error.body : undefined;
  return typeof body === 'object' && body !== null ? body : undefined;
};

/** An SDK_KYC_PROVIDER_ERROR the server marks `retryable`: the registry did not answer, nothing was checked. */
export const isRegistryDown = (error: unknown) => {
  const body = errorBody(error);
  return errorCode(error) === 'SDK_KYC_PROVIDER_ERROR' && !!body && 'retryable' in body && body.retryable === true;
};

/** `body.missing` of a KYC_REGISTRATION_MISSING_DATA error. */
export function missingFieldsOf(error: unknown): string[] {
  const body = errorBody(error);
  const missing = body && 'missing' in body ? body.missing : undefined;
  return Array.isArray(missing) ? missing.filter((item): item is string => typeof item === 'string') : [];
}

/**
 * `body.invalid` and `body.forms` of a KYC_REGISTRATION_MISSING_DATA error: the
 * listed keys that have an answer the provider cannot use, and the forms that hold
 * the listed keys, to reopen.
 */
export function registrationFixOf(error: unknown): { invalid: string[]; forms: { formId: string; keys: string[] }[] } {
  const body = errorBody(error);
  const invalid = body && 'invalid' in body ? body.invalid : undefined;
  const formList = body && 'forms' in body ? body.forms : undefined;
  const strings = (value: unknown) =>
    Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  const forms = Array.isArray(formList)
    ? formList.flatMap((item: unknown): { formId: string; keys: string[] }[] => {
        if (typeof item !== 'object' || item === null || !('formId' in item) || typeof item.formId !== 'string') return [];
        return [{ formId: item.formId, keys: strings('keys' in item ? item.keys : undefined) }];
      })
    : [];
  return { invalid: strings(invalid), forms };
}
