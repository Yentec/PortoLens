import type { UseMutationResult } from '@tanstack/react-query';
import { type ReactNode, type SubmitEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiError } from '../api/api-errors';
import type { ApiPath, ResponseSchema } from '../api/api-fetch';
import { errorMessage } from '../api/error-message';
import { useApiPost } from '../api/use-api-post';
import { useApiPut } from '../api/use-api-put';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { DialogActions } from '../ui/dialog';
import { useWatchedForm } from './form-dialog';
import { InvalidFields } from './invalid-fields';
import { fieldsOf, readForm, type RequestSchema } from './read-form';

interface FormProps<Body extends object, Answer> {
  /** Contract of the request. */
  readonly request: RequestSchema<Body>;
  /** Properties of the request that are not typed in a field. */
  readonly added?: object;
  readonly submitLabel: string;
  /** For a form in a dialog: leaves it without sending the form. */
  readonly onCancel?: () => void;
  /** In a dialog, before its buttons: what happens next, which is not in the request. */
  readonly beforeActions?: ReactNode;
  readonly onSuccess: (answer: Answer, sent: Body) => void;
  /** When the API says no, after the reason is shown: the page may have something better to do. */
  readonly onRefused?: (error: ApiError) => void;
  /** What the entity is now: shown when someone else has changed it in the meantime (412). */
  readonly currentState?: string;
  /** Fields named after the properties of the request. */
  readonly children: ReactNode;
}

interface ApiFormProps<Body extends object, Answer> extends FormProps<Body, Answer> {
  /** Contract of the answer. */
  readonly answer: ResponseSchema<Answer>;
  readonly path: ApiPath;
  /** The version of the entity that the form changes, with a PUT. Without it, the form creates one. */
  readonly version?: number;
}

/**
 * A form that sends its fields to the API (ADR 0036): a POST that creates something or, with a `version`, a
 * PUT that changes it (ADR 0043).
 */
export function ApiForm<Body extends object, Answer>({
  version,
  ...props
}: ApiFormProps<Body, Answer>) {
  return version === undefined ? <PostForm {...props} /> : <PutForm {...props} version={version} />;
}

function PostForm<Body extends object, Answer>({
  answer,
  path,
  ...form
}: ApiFormProps<Body, Answer>) {
  return <Form {...form} sending={useApiPost<Answer, Body>(answer, path)} />;
}

function PutForm<Body extends object, Answer>({
  answer,
  path,
  version,
  ...form
}: ApiFormProps<Body, Answer> & { readonly version: number }) {
  // The one that the user has seen. The page may read a newer one while they type: sent without a word, it
  // would replace the change of someone else.
  const [seen, setSeen] = useState(version);
  const sending = useApiPut<Answer, Body>(answer, path, seen);
  // From then on, the form shows the current state.
  if (isConflict(sending.error) && seen !== version) {
    setSeen(version);
  }

  return <Form {...form} sending={sending} />;
}

/**
 * It checks the fields against the contract first: the user learns what to correct without waiting, in the
 * same words as when the API refuses them.
 *
 * Not a form action of React: it would empty the fields after each attempt, refused ones included.
 */
function Form<Body extends object, Answer>({
  sending,
  request,
  added,
  submitLabel,
  onCancel,
  beforeActions,
  onSuccess,
  onRefused,
  currentState,
  children,
}: FormProps<Body, Answer> & { readonly sending: UseMutationResult<Answer, Error, Body> }) {
  const { t } = useTranslation();
  const form = useRef<HTMLFormElement>(null);
  const [invalidFields, setInvalidFields] = useState<ReadonlySet<string>>(new Set());
  useWatchedForm(form);

  // Each refusal gives a new set, even with the same fields: the focus comes back.
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [invalidFields]);

  let problem: string | undefined;
  if (sending.isError) {
    problem = errorMessage(sending.error, t);
  } else if (invalidFields.size > 0) {
    problem = t('errors.VALIDATION_FAILED');
  }

  function submit(event: SubmitEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (sending.isPending) {
      return;
    }
    sending.reset();
    const values = readForm(request, event.currentTarget, added);
    if (!values.isValid) {
      setInvalidFields(values.invalidFields);
      return;
    }
    setInvalidFields(new Set());
    sending.mutate(values.body, {
      onSuccess,
      onError: (error) => {
        if (error instanceof ApiError) {
          setInvalidFields(fieldsOf(error.errors));
          onRefused?.(error);
        }
      },
    });
  }

  const send = (
    <Button type="submit" isPending={sending.isPending}>
      {submitLabel}
    </Button>
  );

  return (
    // noValidate: the browser would answer first, in its own language.
    <form ref={form} noValidate onSubmit={submit} className="grid max-w-md gap-4">
      <InvalidFields value={invalidFields}>{children}</InvalidFields>
      {problem !== undefined && <Alert>{problem}</Alert>}
      {isConflict(sending.error) && currentState !== undefined && <p>{currentState}</p>}
      {onCancel ? (
        <DialogActions>
          {beforeActions}
          <Button onClick={onCancel}>{t('form.cancel')}</Button>
          {send}
        </DialogActions>
      ) : (
        send
      )}
    </form>
  );
}

function isConflict(error: Error | null): boolean {
  return error instanceof ApiError && error.code === 'CONCURRENT_MODIFICATION';
}
