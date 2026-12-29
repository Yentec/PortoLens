import type { AccountResponse } from '@portolens/contracts';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { formatMoney } from '../../i18n/format-money';
import { useLanguage } from '../../i18n/use-language';
import { AccountKindText } from './account-kind-text';

interface AccountsTableProps {
  readonly workspaceId: string;
  readonly label: string;
  readonly accounts: readonly AccountResponse[];
}

/** Without a total: cash and the contributions to an investment do not add up (ADR 0007). */
export function AccountsTable({ workspaceId, label, accounts }: AccountsTableProps) {
  const { t } = useTranslation();
  const language = useLanguage();

  return (
    <table aria-label={label} className="w-full">
      <thead className="border-b border-border text-sm text-muted-foreground">
        <tr>
          <th scope="col" className="py-2 text-start font-normal">
            {t('accounts.name')}
          </th>
          <th scope="col" className="py-2 text-end font-normal">
            {t('accounts.balance')}
          </th>
        </tr>
      </thead>
      <tbody>
        {accounts.map(({ id, name, kind, balance }) => (
          <tr key={id} className="border-b border-border align-top">
            <th scope="row" className="py-3 pe-4 text-start font-normal">
              <Link
                to="/workspaces/$workspaceId/accounts/$accountId"
                params={{ workspaceId, accountId: id }}
                className="wrap-anywhere"
              >
                {name}
              </Link>
              <span className="block text-sm text-muted-foreground">
                <AccountKindText kind={kind} />
              </span>
            </th>
            <td className="py-3 text-end whitespace-nowrap tabular-nums">
              {formatMoney(balance, language)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
