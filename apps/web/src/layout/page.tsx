import { type ReactNode, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

interface PageProps {
  /** Heading of the page, and title of the browser tab. */
  readonly title: string;
  readonly children?: ReactNode;
}

/**
 * A page of the application. The browser does not see the change of page: without the focus on its
 * heading, a screen reader would say nothing, and the keyboard would stay where the link was.
 */
export function Page({ title, children }: PageProps) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  const tabTitle = `${title} – ${t('app.title')}`;
  useEffect(() => {
    document.title = tabTitle;
  }, [tabTitle]);

  return (
    <div className="space-y-4">
      {/* No outline: the application moves the focus here, nobody did with the keyboard. */}
      <h1
        ref={heading}
        tabIndex={-1}
        className="text-2xl font-semibold tracking-tight outline-none"
      >
        {title}
      </h1>
      {children}
    </div>
  );
}
