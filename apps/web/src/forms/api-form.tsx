import { type ReactNode, type SubmitEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiError } from '../api/api-errors';
import type { ApiPath, ResponseSchema } from '../api/api-fetch';
import { errorMessage } from '../api/error-message';
import { useApiPost } from '../api/use-api-post';
import { Alert } from '../ui/alert';
import { Button } from '../ui/button';
import { InvalidFields } from './invalid-fields';
import { fieldsOf, readForm, type RequestSchema } from './read-form';

interface ApiFormProps<Body extends object, Answer> {
  /** Contracts of the request and of its answer. */
  readonly request: RequestSchema<Body>;
  readonly answer: ResponseSchema<Answer>;
  readonly path: ApiPath;
  /** Properties of the request that are not typed in a field. */
  readonly added?: object;
  readonly submitLabel: string;
  readonly onSuccess: (answer: Answer, sent: Body) => void;
  /** When the API says no, after the reason is shown: the page may have something better to do. */
  readonly onRefused?: (error: ApiError) => void;
  /** Fields named after the properties of the request. */
  readonly children: ReactNode;
}

/**
 * A form that sends its fields to the API (ADR 0036). It checks them against the contract first: the
 * user learns what to correct without waiting, in the same words as when the API refuses them.
 *
 * Not a form action of React: it would empty the fields after each attempt, refused ones included.
 */
export function ApiForm<Body extends object, Answer>({
  request,
  answer,
  path,
  added,
  submitLabel,
  onSuccess,
  onRefused,
  children,
}: ApiFormProps<Body, Answer>) {
  const { t } = useTranslation();
  const form = useRef<HTMLFormElement>(null);
  const post = useApiPost<Answer, Body>(answer, path);
  const [invalidFields, setInvalidFields] = useState<ReadonlySet<string>>(new Set());

  // Each refusal gives a new set, even with the same fields: the focus comes back.
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [invalidFields]);

  let problem: string | undefined;
  if (post.isError) {
    problem = errorMessage(post.error, t);
  } else if (invalidFields.size > 0) {
    problem = t('errors.VALIDATION_FAILED');
  }

  function submit(event: SubmitEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (post.isPending) {
      return;
    }
    post.reset();
    const values = readForm(request, event.currentTarget, added);
    if (!values.isValid) {
      setInvalidFields(values.invalidFields);
      return;
    }
    setInvalidFields(new Set());
    post.mutate(values.body, {
      onSuccess,
      onError: (error) => {
        if (error instanceof ApiError) {
          setInvalidFields(fieldsOf(error.errors));
          onRefused?.(error);
        }
      },
    });
  }

  return (
    // noValidate: the browser would answer first, in its own language.
    <form
      ref={form}
      noValidate
      onSubmit={submit}
      className="grid max-w-md justify-items-start gap-4"
    >
      <InvalidFields value={invalidFields}>{children}</InvalidFields>
      {problem !== undefined && <Alert>{problem}</Alert>}
      <Button type="submit" isPending={post.isPending}>
        {submitLabel}
      </Button>
    </form>
  );
}
