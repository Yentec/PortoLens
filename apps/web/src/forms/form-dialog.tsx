import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmDialog } from '../ui/confirm-dialog';
import { Dialog } from '../ui/dialog';

type HasUnsaved = () => boolean;

/** Tells the dialog how to know whether its form has something to lose, for as long as the form is there. */
const FormToWatch = createContext<((hasUnsaved: HasUnsaved) => () => void) | undefined>(undefined);

interface FormDialogProps {
  readonly title: string;
  readonly initialFocus?: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
  /** An `ApiForm`. Its "Cancel" says what it does: it calls `onClose` without a question. */
  readonly children: ReactNode;
}

/** A dialog for a long form: Escape and a press outside ask first, when something would be lost (ADR 0048). */
export function FormDialog({ onClose, children, ...dialog }: FormDialogProps) {
  const { t } = useTranslation();
  const [isAsking, setIsAsking] = useState(false);
  const hasUnsaved = useRef<HasUnsaved>(undefined);

  const watch = useCallback((ofTheForm: HasUnsaved) => {
    hasUnsaved.current = ofTheForm;
    return () => {
      hasUnsaved.current = undefined;
      // It was sent in the meantime: there is nothing left to ask.
      setIsAsking(false);
    };
  }, []);

  return (
    <Dialog
      {...dialog}
      onClose={() => {
        if (hasUnsaved.current?.()) {
          setIsAsking(true);
        } else {
          onClose();
        }
      }}
    >
      <FormToWatch value={watch}>{children}</FormToWatch>
      {isAsking && (
        <ConfirmDialog
          title={t('form.leave')}
          cancelLabel={t('form.stayInIt')}
          onCancel={() => {
            setIsAsking(false);
          }}
          confirmLabel={t('form.leaveIt')}
          onConfirm={onClose}
        >
          {t('form.notSaved')}
        </ConfirmDialog>
      )}
    </Dialog>
  );
}

/** For the form in the dialog: compares what it has with what it had when it appeared. */
export function useWatchedForm(form: RefObject<HTMLFormElement | null>): void {
  const watch = useContext(FormToWatch);

  useEffect(() => {
    const element = form.current;
    if (watch === undefined || element === null) {
      return;
    }
    const before = contentOf(element);
    return watch(() => contentOf(element) !== before);
  }, [form, watch]);
}

/** What is typed, and not only what was understood of it, which is what the form sends. */
function contentOf(form: HTMLFormElement): string {
  const fields = [...form.elements].filter((field) => field instanceof HTMLInputElement);
  return JSON.stringify(
    fields
      // A list with a search: its hidden field says what is chosen. A checkbox without a name is not in the request.
      .filter(({ role, type, name }) => role !== 'combobox' && (type !== 'checkbox' || name !== ''))
      .map(({ type, checked, value }) =>
        type === 'checkbox' || type === 'radio' ? checked : value,
      )
      // An empty field that has come since then holds nothing.
      .filter((content) => content !== ''),
  );
}
