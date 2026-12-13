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
            className="btn-coral inline-flex items-center rounded-md px-3 py-1.5 text-sm"
          >
            Back to Overview
          </Link>
        }
      />
    </div>
  );
}
