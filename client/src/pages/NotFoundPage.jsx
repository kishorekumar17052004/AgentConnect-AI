import { Link } from 'react-router-dom';
import { PageHeader } from '../components/common/PageHeader.jsx';
import { StateBanner } from '../components/common/StateBanner.jsx';

export function NotFoundPage() {
  return (
    <div>
      <PageHeader
        title="Page Not Found"
        subtitle="The requested console route does not exist."
      />
      <StateBanner
        variant="error"
        title="404 — Route not found"
        message="Return to the Operations Overview to continue."
        action={
          <Link
            to="/"
            className="inline-flex items-center rounded-sm bg-coral px-3 py-1.5 text-sm font-semibold text-forest hover:bg-coral/90"
          >
            Back to Overview
          </Link>
        }
      />
    </div>
  );
}
