'use client';

import type { RequirementForm, RequirementFormField } from '@pollar/core';
import { useEffect, useRef, useState } from 'react';
import { usePollar } from '../../context';
import { PollarModalFooter } from '../commons';
import { buildModalCssVars, modalChrome } from '../modal-theme';
import {
  answersOf,
  COPY,
  correctionErrors,
  fieldErrorMessage,
  fieldErrorsOf,
  initialValues,
  localFieldError,
  localFieldErrors,
  localized,
  visibleFields,
  type FormLanguage,
  type FormValues,
} from './form-fields';
import { useModalLanguage } from '../../language';
import '../shared.css';
import './RequirementFormModal.css';
import { StepBackButton } from '../StepBackButton';
import { ModalFrame } from '../ModalFrame';
import { PollarSelect } from '../PollarSelect';

interface RequirementFormModalProps {
  formId: string;
  /** Position of this step among the steps of the flow that opened it, when known. */
  progress?: { position: number; total: number };
  onClose: () => void;
  /** Called once the answers are stored. */
  onSubmitted: () => void;
  /** Language of the modal, as a BCP 47 tag. A language pinned in the dashboard wins over it. */
  language?: string | undefined;
  /** Render the card in the page instead of over a backdrop, without its close buttons. */
  inline?: boolean;
  /** Inline, the way back to the flow that opened the step: its header arrow and secondary button. */
  onBack?: () => void;
}

function FieldInput({
  field,
  value,
  language,
  disabled,
  invalid,
  onChange,
  onBlur,
}: {
  field: RequirementFormField;
  value: FormValues[string];
  language: FormLanguage;
  disabled: boolean;
  /** The field shows an error, in the element `${id}-error`. */
  invalid: boolean;
  onChange: (value: FormValues[string]) => void;
  onBlur: () => void;
}) {
  const id = `pollar-form-${field.key}`;
  const described = invalid ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {};
  const text = typeof value === 'string' ? value : '';
  switch (field.type) {
    case 'select':
      return (
        <PollarSelect
          id={id}
          value={text}
          disabled={disabled}
          onChange={onChange}
          options={(field.options ?? []).map((option) => ({
            value: option.value,
            label: localized(option.label, language),
          }))}
        />
      );
    case 'multiselect': {
      const selected = Array.isArray(value) ? value : [];
      return (
        <div className="pollar-form-choices">
          {(field.options ?? []).map((option) => (
            <label key={option.value} className="pollar-form-choice">
              <input
                type="checkbox"
                checked={selected.includes(option.value)}
                disabled={disabled}
                onChange={(e) =>
                  onChange(e.target.checked ? [...selected, option.value] : selected.filter((item) => item !== option.value))
                }
              />
              {localized(option.label, language)}
            </label>
          ))}
        </div>
      );
    }
    case 'textarea':
      return (
        <textarea
          id={id}
          className="pollar-input pollar-form-textarea"
          value={text}
          disabled={disabled}
          maxLength={field.validation?.maxLength}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          {...described}
        />
      );
    default:
      return (
        <input
          id={id}
          className="pollar-input"
          type={field.type === 'phone' ? 'tel' : field.type === 'text' ? 'text' : field.type}
          inputMode={field.type === 'number' ? 'decimal' : undefined}
          value={text}
          disabled={disabled}
          min={field.validation?.min}
          max={field.validation?.max}
          maxLength={field.validation?.maxLength}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          {...described}
        />
      );
  }
}

/** One FORM requirement step: the form a ramp route, a card provider or the app asks for, prefilled with the user's previous answers. */
export function RequirementFormModal({
  formId,
  progress,
  onClose,
  onSubmitted,
  language: languageProp,
  inline = false,
  onBack,
}: RequirementFormModalProps) {
  const { getClient, styles } = usePollar();
  const client = getClient();
  const { theme, accentColor, styleOverrides, overlayStyle } = modalChrome(styles);
  const cssVars = buildModalCssVars(theme, accentColor, styleOverrides, 'hero');
  const language = useModalLanguage(languageProp);
  const copy = COPY[language];

  const [form, setForm] = useState<RequirementForm | null>(null);
  const [values, setValues] = useState<FormValues>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    // Set on every mount: development mounts components twice, and the cleanup of the
    // first mount would otherwise leave this false and drop every response.
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    client
      .getRequirementForm(formId)
      .then((loaded) => {
        if (!mounted.current) return;
        setForm(loaded);
        setValues(initialValues(loaded.fields, loaded.answers));
        setFieldErrors(correctionErrors(loaded));
      })
      .catch(() => mounted.current && setError(copy.loadError));
    // The client instance and the copy do not change while the modal is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formId]);

  /**
   * Show (or clear) one field's local error; an empty value keeps what the server said. Only a change clears an
   * error: leaving a field the provider sent back, its answer untouched, keeps the correction on it.
   */
  function recheck(field: RequirementFormField, value: FormValues[string] | undefined, onlyIfShown: boolean) {
    if (typeof value === 'string' && !value.trim()) return;
    setFieldErrors((errors) => {
      if (onlyIfShown && !(field.key in errors)) return errors;
      const next = { ...errors };
      const error = localFieldError(field, value);
      if (error) next[field.key] = error;
      else if (onlyIfShown) delete next[field.key];
      return next;
    });
  }

  // A field is checked when the user leaves it; once it shows an error, every keystroke rechecks it.
  function change(field: RequirementFormField, value: FormValues[string]) {
    setValues((v) => ({ ...v, [field.key]: value }));
    recheck(field, value, true);
  }

  function blur(field: RequirementFormField) {
    recheck(field, values[field.key], false);
  }

  async function submit() {
    if (!form) return;
    setError(null);
    const shown = visibleFields(form.fields, values);
    const local = localFieldErrors(shown, values);
    // Beside the corrections still standing, not in their place.
    if (Object.keys(local).length) return setFieldErrors((errors) => ({ ...errors, ...local }));
    setSubmitting(true);
    setFieldErrors({});
    try {
      await client.submitRequirementForm(form.formId, answersOf(shown, values));
      if (mounted.current) onSubmitted();
    } catch (e) {
      if (!mounted.current) return;
      const byField = fieldErrorsOf(e);
      if (byField) setFieldErrors(byField);
      else setError(copy.submitError);
    } finally {
      if (mounted.current) setSubmitting(false);
    }
  }

  return (
    <ModalFrame inline={inline} overlayStyle={overlayStyle} {...(!submitting && { onClose })}>
      <div
        className={`pollar-modal-card pollar-form-modal ${inline ? 'pollar-modal-card--inline' : ''}`}
        role={inline ? 'region' : 'dialog'}
        aria-modal={inline ? undefined : true}
        aria-label={form?.name ?? copy.title}
        style={cssVars}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pollar-modal-header">
          {inline && onBack && <StepBackButton label={copy.back} onBack={onBack} />}
          <div className="pollar-form-header-text">
            <h2 className="pollar-modal-title">{form?.name ?? copy.title}</h2>
            {progress && (
              <p className="pollar-form-subtitle">
                {copy.step.replace('{n}', String(progress.position)).replace('{total}', String(progress.total))}
              </p>
            )}
          </div>
          {!inline && (
            <button type="button" className="pollar-modal-close" onClick={onClose} aria-label={copy.close}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
                <path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>

        {error && (
          <p className="pollar-form-error" role="alert">
            {error}
          </p>
        )}

        {!form && !error && (
          <div className="pollar-loading-block">
            <div className="pollar-spinner" />
            <span>{copy.loading}</span>
          </div>
        )}

        {form && (
          <form
            className="pollar-form-body"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {form.description && <p className="pollar-form-description">{form.description}</p>}
            {form.corrections && (
              <div className="pollar-form-error pollar-form-corrections" role="status">
                <p>{copy.corrections}</p>
                {form.corrections.note && <p className="pollar-form-corrections-note">{form.corrections.note}</p>}
              </div>
            )}
            {visibleFields(form.fields, values).map((field) => {
              const fieldError = fieldErrors[field.key];
              const help = localized(field.help, language);
              return (
                <div key={field.key} className="pollar-form-field">
                  {field.type === 'checkbox' ? (
                    <label className="pollar-form-choice">
                      <input
                        type="checkbox"
                        checked={values[field.key] === true}
                        disabled={submitting}
                        onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.checked }))}
                      />
                      {localized(field.label, language)}
                      {field.required && <span className="pollar-form-required"> *</span>}
                    </label>
                  ) : (
                    <>
                      <label htmlFor={`pollar-form-${field.key}`} className="pollar-form-label">
                        {localized(field.label, language)}
                        {field.required && <span className="pollar-form-required"> *</span>}
                      </label>
                      <FieldInput
                        field={field}
                        value={values[field.key] ?? ''}
                        language={language}
                        disabled={submitting}
                        invalid={!!fieldError}
                        onChange={(value) => change(field, value)}
                        onBlur={() => blur(field)}
                      />
                    </>
                  )}
                  {help && <span className="pollar-form-help">{help}</span>}
                  {fieldError && (
                    <span id={`pollar-form-${field.key}-error`} className="pollar-form-field-error" role="alert">
                      {fieldErrorMessage(fieldError, language)}
                    </span>
                  )}
                </div>
              );
            })}
            <div className="pollar-modal-actions">
              {(!inline || onBack) && (
                <button
                  type="button"
                  className="pollar-btn-secondary"
                  onClick={inline ? onBack : onClose}
                  disabled={submitting}
                >
                  {inline ? copy.back : copy.close}
                </button>
              )}
              <button type="submit" className="pollar-btn-primary" disabled={submitting}>
                {submitting ? copy.submitting : copy.submit}
              </button>
            </div>
          </form>
        )}
        <PollarModalFooter />
      </div>
    </ModalFrame>
  );
}
