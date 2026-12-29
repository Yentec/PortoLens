import { getRouteApi } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Page } from '../../layout/page';

const workspaceRoute = getRouteApi('/signed-in/workspaces/$workspaceId');

/** The home page of a workspace, until it has accounts to show (lot 5). */
export function WorkspacePage() {
  const { t } = useTranslation();
  const { name, timezone } = workspaceRoute.useLoaderData();

  return (
    <Page title={name}>
      <dl>
        <dt className="text-sm text-muted">{t('workspace.timezone')}</dt>
        <dd>{timezone}</dd>
      </dl>
    </Page>
  );
}
