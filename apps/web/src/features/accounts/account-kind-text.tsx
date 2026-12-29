import type { AccountKind } from '@portolens/contracts';
import { useTranslation } from 'react-i18next';

/** The kind of an account and, for an investment, what its balance is not (ADR 0007). */
export function AccountKindText({ kind }: { readonly kind: AccountKind }) {
  const { t } = useTranslation();

  return (
    <>
      {t(`accounts.kind.${kind}`)}
      {kind === 'INVESTMENT' && ` – ${t('accounts.netContributions')}`}
    </>
  );
}
