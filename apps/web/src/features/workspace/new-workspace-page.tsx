import {
  createWorkspaceRequestSchema,
  WORKSPACE_NAME_LENGTH,
  workspaceResponseSchema,
} from '@portolens/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiForm } from '../../forms/api-form';
import { SelectField } from '../../forms/select-field';
import { TextField } from '../../forms/text-field';
import { useLanguage } from '../../i18n/use-language';
import { Page } from '../../layout/page';
import { meQuery } from '../session/me-query';
import { timeZones } from './time-zones';

export function NewWorkspacePage() {
  const { t } = useTranslation();
  const language = useLanguage();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [{ names, detected }] = useState(timeZones);

  /** The home page asks the API again which workspace to open. */
  function openWorkspace(): void {
    queryClient.removeQueries({ queryKey: meQuery.queryKey });
    void navigate({ to: '/', replace: true });
  }

  return (
    <Page title={t('newWorkspace.title')}>
      <p>{t('newWorkspace.explanation')}</p>
      <ApiForm
        request={createWorkspaceRequestSchema}
        answer={workspaceResponseSchema}
        path="/api/v1/workspaces"
        added={{ language }}
        submitLabel={t('newWorkspace.submit')}
        onSuccess={openWorkspace}
        onRefused={({ code }) => {
          // Created in another tab, or by a first attempt whose answer was lost (ADR 0035).
          if (code === 'WORKSPACE_ALREADY_EXISTS') {
            openWorkspace();
          }
        }}
      >
        <TextField
          name="name"
          autoComplete="off"
          label={t('newWorkspace.name')}
          expected={t('newWorkspace.nameExpected', WORKSPACE_NAME_LENGTH)}
        />
        <SelectField
          name="timezone"
          options={names}
          defaultValue={detected}
          isRule
          label={t('workspace.timezone')}
          expected={t('newWorkspace.timezoneExpected')}
        />
      </ApiForm>
    </Page>
  );
}
