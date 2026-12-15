import {
  localizedText,
  type PollarLanguage,
  type RequirementForm,
  type RequirementFormAnswers,
  type RequirementFormField,
} from '@pollar/core';

export type FormLanguage = PollarLanguage;

/** The browser's language tag: the last source of the modal language (see `useModalLanguage`). */
export function deviceLanguageTag(): string {
  return typeof navigator !== 'undefined' ? navigator.language : '';
}

/** A field's label, help or option in the modal's language, else the closest one it has. */
export const localized = localizedText;

/** Values as the inputs hold them: text for every text-like input. */
export type FormValues = Record<string, string | boolean | string[]>;

export function initialValues(fields: RequirementFormField[], answers: RequirementFormAnswers): FormValues {
  const values: FormValues = {};
  for (const field of fields) {
    const answer = answers[field.key];
    if (field.type === 'checkbox') values[field.key] = answer === true;
    else if (field.type === 'multiselect') values[field.key] = Array.isArray(answer) ? answer : [];
    else values[field.key] = answer === undefined || answer === null ? '' : String(answer);
  }
  return values;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * What one input can tell before the server does, with the same rules the server
 * applies: a number that is not one or is out of range, a date outside
 * `YYYY-MM-DD`, text shorter or longer than allowed or not matching the field's pattern. The
 * server checks all of it again, so a custom UI cannot skip it; this only answers
 * sooner. Empty values are left to the server's `required`.
 */
export function localFieldError(field: RequirementFormField, value: FormValues[string] | undefined): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const text = value.trim();
  const rules = field.validation ?? {};
  if (field.type === 'number') {
    const number = Number(text);
    if (!Number.isFinite(number)) return 'invalid_type';
    if (rules.min !== undefined && number < rules.min) return 'too_small';
    if (rules.max !== undefined && number > rules.max) return 'too_large';
    return null;
  }
  if (field.type === 'date') {
    return DATE.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`)) ? null : 'invalid_format';
  }
  if (field.type === 'select' || field.type === 'multiselect' || field.type === 'checkbox') return null;
  if (rules.minLength !== undefined && text.length < rules.minLength) return 'too_short';
  if (rules.maxLength !== undefined && text.length > rules.maxLength) return 'too_long';
  if (rules.pattern) {
    try {
      if (!new RegExp(rules.pattern).test(text)) return 'pattern';
    } catch {
      // A pattern this engine cannot compile is left to the server.
    }
  }
  return null;
}

export function localFieldErrors(fields: RequirementFormField[], values: FormValues): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const error = localFieldError(field, values[field.key]);
    if (error) errors[field.key] = error;
  }
  return errors;
}

/**
 * The fields asked with the current values: one with `showIf` only while the earlier
 * field it names answers one of its values, the way the server judges it. A hidden
 * field is neither checked nor sent.
 */
export function visibleFields(fields: RequirementFormField[], values: FormValues): RequirementFormField[] {
  const shown: RequirementFormField[] = [];
  const answered: Record<string, string[]> = {};
  for (const field of fields) {
    const condition = field.showIf;
    if (condition && !(answered[condition.key] ?? []).some((value) => condition.in.includes(value))) continue;
    shown.push(field);
    const value = values[field.key];
    answered[field.key] = Array.isArray(value) ? value : typeof value === 'boolean' ? [String(value)] : value ? [value] : [];
  }
  return shown;
}

/** The answers to send: numbers as numbers, empty inputs left out so the server reports them. */
export function answersOf(fields: RequirementFormField[], values: FormValues): RequirementFormAnswers {
  const answers: RequirementFormAnswers = {};
  for (const field of fields) {
    const value = values[field.key];
    if (field.type === 'checkbox') {
      answers[field.key] = value === true;
    } else if (field.type === 'multiselect') {
      if (Array.isArray(value) && value.length) answers[field.key] = value;
    } else if (typeof value === 'string' && value.trim()) {
      answers[field.key] = field.type === 'number' ? Number(value) : value.trim();
    }
  }
  return answers;
}

const MESSAGES: Record<FormLanguage, Record<string, string>> = {
  en: {
    required: 'This field is required.',
    invalid_type: 'This value is not valid.',
    invalid_option: 'Choose one of the options.',
    too_short: 'This is too short.',
    too_long: 'This is too long.',
    too_small: 'This value is too small.',
    too_large: 'This value is too large.',
    pattern: 'This does not have the expected format.',
    invalid_format: 'This does not have the expected format.',
    refused: 'This value was not accepted. Check it and correct it.',
    review: 'Please review this value.',
    invalid_cpf: 'This CPF is not valid. Check its digits.',
    invalid_postal_code: 'The CEP must have 8 digits.',
    invalid_state: 'Use your state code, such as SP or RJ.',
    invalid_country: 'Choose a country from the list.',
    in_use: 'This is already in use on the payment service. Use another one.',
  },
  es: {
    required: 'Este campo es obligatorio.',
    invalid_type: 'Este valor no es válido.',
    invalid_option: 'Elige una de las opciones.',
    too_short: 'Es demasiado corto.',
    too_long: 'Es demasiado largo.',
    too_small: 'Este valor es demasiado bajo.',
    too_large: 'Este valor es demasiado alto.',
    pattern: 'No tiene el formato esperado.',
    invalid_format: 'No tiene el formato esperado.',
    refused: 'Este dato no fue aceptado. Revísalo y corrígelo.',
    review: 'Revisa este dato, por favor.',
    invalid_cpf: 'Este CPF no es válido. Revisa sus dígitos.',
    invalid_postal_code: 'El CEP debe tener 8 dígitos.',
    invalid_state: 'Usa el código de tu estado, como SP o RJ.',
    invalid_country: 'Elige un país de la lista.',
    in_use: 'Ya está en uso en el servicio de pagos. Usa otro.',
  },
  pt: {
    required: 'Este campo é obrigatório.',
    invalid_type: 'Este valor não é válido.',
    invalid_option: 'Escolha uma das opções.',
    too_short: 'É curto demais.',
    too_long: 'É longo demais.',
    too_small: 'Este valor é baixo demais.',
    too_large: 'Este valor é alto demais.',
    pattern: 'Não tem o formato esperado.',
    invalid_format: 'Não tem o formato esperado.',
    refused: 'Este dado não foi aceito. Revise e corrija.',
    review: 'Revise este dado, por favor.',
    invalid_cpf: 'Este CPF não é válido. Confira os dígitos.',
    invalid_postal_code: 'O CEP deve ter 8 dígitos.',
    invalid_state: 'Use a sigla do seu estado, como SP ou RJ.',
    invalid_country: 'Escolha um país da lista.',
    in_use: 'Já está em uso no serviço de pagamento. Use outro.',
  },
};

export function fieldErrorMessage(code: string, language: FormLanguage): string {
  return MESSAGES[language][code] ?? MESSAGES[language].invalid_type!;
}

/** The answers the form comes back to correct, each marked with why until the user changes it. */
export function correctionErrors(form: RequirementForm): Record<string, string> {
  const codes = form.corrections?.codes ?? {};
  return Object.fromEntries((form.corrections?.keys ?? []).map((key) => [key, codes[key] ?? 'refused']));
}

/** The per-field errors of a KYC_FORM_INVALID_ANSWERS error, by key; null when it names none. */
export function fieldErrorsOf(error: unknown): Record<string, string> | null {
  if (!error || typeof error !== 'object') return null;
  if (!('code' in error) || error.code !== 'KYC_FORM_INVALID_ANSWERS') return null;
  const body = 'body' in error ? error.body : undefined;
  const list = typeof body === 'object' && body !== null && 'errors' in body ? body.errors : undefined;
  if (!Array.isArray(list)) return null;
  const items: unknown[] = list;
  const errors: Record<string, string> = {};
  for (const item of items) {
    if (typeof item !== 'object' || item === null || !('key' in item) || !('code' in item)) continue;
    if (typeof item.key === 'string' && typeof item.code === 'string') errors[item.key] = item.code;
  }
  return Object.keys(errors).length ? errors : null;
}

export const COPY: Record<
  FormLanguage,
  Record<
    'title' | 'loading' | 'submit' | 'submitting' | 'close' | 'back' | 'loadError' | 'submitError' | 'step' | 'corrections',
    string
  >
> = {
  en: {
    title: 'A few more details',
    loading: 'Loading the form…',
    submit: 'Continue',
    submitting: 'Saving…',
    close: 'Close',
    back: 'Back',
    loadError: 'Could not load the form. Please try again.',
    submitError: 'Could not save your answers. Please try again.',
    step: 'Step {n} of {total}',
    corrections: 'Some of your answers were not accepted. Correct the marked fields.',
  },
  es: {
    title: 'Unos datos más',
    loading: 'Cargando el formulario…',
    submit: 'Continuar',
    submitting: 'Guardando…',
    close: 'Cerrar',
    back: 'Volver',
    loadError: 'No se pudo cargar el formulario. Intenta de nuevo.',
    submitError: 'No se pudieron guardar tus respuestas. Intenta de nuevo.',
    step: 'Paso {n} de {total}',
    corrections: 'Algunas de tus respuestas no fueron aceptadas. Corrige los campos marcados.',
  },
  pt: {
    title: 'Mais alguns dados',
    loading: 'Carregando o formulário…',
    submit: 'Continuar',
    submitting: 'Salvando…',
    close: 'Fechar',
    back: 'Voltar',
    loadError: 'Não foi possível carregar o formulário. Tente novamente.',
    submitError: 'Não foi possível salvar suas respostas. Tente novamente.',
    step: 'Passo {n} de {total}',
    corrections: 'Algumas das suas respostas não foram aceitas. Corrija os campos marcados.',
  },
};
