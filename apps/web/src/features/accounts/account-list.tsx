import type { AccountResponse } from '@portolens/contracts';
import { Link } from '@tanstack/react-router';
import { ChevronRightIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { formatDate } from '../../i18n/format-date';
import { formatMoney } from '../../i18n/format-money';
import { useLanguage } from '../../i18n/use-language';

interface AccountListProps {
  readonly workspaceId: string;
  readonly accounts: readonly AccountResponse[];
  /** When nothing above the list says it. */
  readonly isKindShown?: boolean;
}

/** Without a total: cash and the contributions to an investment do not add up (ADR 0007). */
export function AccountList({ workspaceId, accounts, isKindShown = false }: AccountListProps) {
  const { t } = useTranslation();
  const language = useLanguage();

  const kindOf = ({ kind }: AccountResponse) =>
    kind === 'INVESTMENT'
      ? `${t('accounts.kind.INVESTMENT')} – ${t('accounts.netContributions')}`
      : t(`accounts.kind.${kind}`);

  return (
    <ul className="divide-y divide-border">
      {accounts.map((account) => (
        <li key={account.id}>
          {/* The whole line. The outline is inside: the card would cut it. */}
          <Link
            to="/workspaces/$workspaceId/accounts/$accountId"
            params={{ workspaceId, accountId: account.id }}
            className="flex items-center gap-3 px-4 py-3 text-foreground no-underline -outline-offset-2 hover:bg-muted"
          >
            <span className="me-auto min-w-0">
              <span className="block font-medium wrap-anywhere">{account.name}</span>{' '}
              <span className="block text-sm text-muted-foreground">
                {isKindShown
                  ? kindOf(account)
                  : t('accounts.trackedSince', {
                      date: formatDate(account.opening.date, language),
                    })}
              </span>
            </span>{' '}
            <span className="font-medium whitespace-nowrap tabular-nums">
              {formatMoney(account.balance, language)}
            </span>
            <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
