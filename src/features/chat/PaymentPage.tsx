import { useState } from 'react';
import { useAuth } from '../../auth';
import { Badge, Button, DataTable, type Column } from '../../ui';
import { UserTopNav } from './UserTopNav';

type BillingCycle = 'monthly' | 'annual';
type PlanId = 'free' | 'pro' | 'team';

interface PlanOption {
  id: PlanId;
  name: string;
  tagline: string;
  monthlyPrice: string;
  annualPrice: string;
  unit: string;
  popular?: boolean;
  features: string[];
}

const PLANS: PlanOption[] = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'For occasional topic drills and getting started.',
    monthlyPrice: '$0',
    annualPrice: '$0',
    unit: '/mo',
    features: [
      '3 interviews / month',
      'Topic mode practice drills',
      'Live streaming feedback',
      'Basic session history',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'Full interview prep with CV Review Studio & RAG reports.',
    monthlyPrice: '$19',
    annualPrice: '$15',
    unit: '/mo',
    popular: true,
    features: [
      'Unlimited technical interviews',
      'JD & Personalized CV modes',
      'CV Review Studio & diff rewrites',
      'Full Skill Reports with RAG citations',
    ],
  },
  {
    id: 'team',
    name: 'Team',
    tagline: 'For engineering teams calibrating hiring loops.',
    monthlyPrice: '$49',
    annualPrice: '$39',
    unit: '/seat/mo',
    features: [
      'Everything in Pro',
      'Shared Knowledge Base (KB)',
      'Admin Console & user roles',
      'Custom interview rubrics',
    ],
  },
];

interface InvoiceRow {
  id: string;
  date: string;
  plan: string;
  amount: string;
  status: 'Paid';
}

const MOCK_INVOICES: InvoiceRow[] = [
  { id: 'INV-2026-004', date: 'Nov 01, 2026', plan: 'Pro (Monthly)', amount: '$19.00', status: 'Paid' },
  { id: 'INV-2026-003', date: 'Oct 01, 2026', plan: 'Pro (Monthly)', amount: '$19.00', status: 'Paid' },
  { id: 'INV-2026-002', date: 'Sep 01, 2026', plan: 'Pro (Monthly)', amount: '$19.00', status: 'Paid' },
  { id: 'INV-2026-001', date: 'Aug 01, 2026', plan: 'Free', amount: '$0.00', status: 'Paid' },
];

const INVOICE_COLUMNS: Column<InvoiceRow>[] = [
  {
    key: 'id',
    header: 'Invoice',
    render: (row) => <span className="font-mono text-xs text-fg">{row.id}</span>,
  },
  {
    key: 'date',
    header: 'Date',
    render: (row) => <span className="font-sans text-xs text-muted">{row.date}</span>,
  },
  {
    key: 'plan',
    header: 'Plan',
    render: (row) => <span className="font-sans text-xs text-fg">{row.plan}</span>,
  },
  {
    key: 'amount',
    header: 'Amount',
    render: (row) => <span className="font-mono text-xs text-fg">{row.amount}</span>,
  },
  {
    key: 'status',
    header: 'Status',
    render: (row) => <Badge tone="accent">{row.status}</Badge>,
  },
];

export function PaymentPage() {
  const { user } = useAuth();
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [currentPlan, setCurrentPlan] = useState<PlanId>('free');
  const [notice, setNotice] = useState<string | null>(null);

  const handleSelectPlan = (plan: PlanOption) => {
    setCurrentPlan(plan.id);
    const price = billingCycle === 'annual' ? plan.annualPrice : plan.monthlyPrice;
    const cycleLabel = billingCycle === 'annual' ? 'Annual' : 'Monthly';
    setNotice(
      `Plan updated to ${plan.name} (${price}${plan.unit}, ${cycleLabel}). Frontend preview only — no charge was made.`,
    );
  };

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-fg">
      <UserTopNav />

      <main className="px-grid-bg flex-1">
        <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
          {/* Header + Frontend preview banner */}
          <header className="space-y-4 border-b-2 border-border pb-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="m-0 font-sans text-xs font-semibold uppercase tracking-wider text-accent">
                  Subscription & Invoices
                </p>
                <h1 className="m-0 font-sans text-2xl font-bold tracking-tight text-fg sm:text-3xl">
                  Plans & Billing
                </h1>
              </div>

              <div
                role="status"
                className="inline-flex items-center gap-2 border-2 border-green/50 bg-green/10 px-3 py-1.5 font-sans text-xs font-medium text-green"
              >
                <span>
                  All features are currently free &amp; unlocked for every account — frontend preview only (no backend payment processing)
                </span>
              </div>
            </div>

            {/* Billing cycle toggle */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="m-0 font-sans text-sm text-muted">
                Choose the plan that fits your interview preparation cadence.
              </p>

              <div
                role="group"
                aria-label="Billing cycle"
                className="inline-flex border-2 border-border bg-surface p-1"
              >
                <button
                  type="button"
                  aria-pressed={billingCycle === 'monthly'}
                  onClick={() => setBillingCycle('monthly')}
                  className={`cursor-pointer px-3.5 py-1.5 font-sans text-xs font-semibold transition-colors ${
                    billingCycle === 'monthly'
                      ? 'bg-accent text-on-accent'
                      : 'text-muted hover:text-fg'
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  aria-pressed={billingCycle === 'annual'}
                  onClick={() => setBillingCycle('annual')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 px-3.5 py-1.5 font-sans text-xs font-semibold transition-colors ${
                    billingCycle === 'annual'
                      ? 'bg-accent text-on-accent'
                      : 'text-muted hover:text-fg'
                  }`}
                >
                  <span>Annual</span>
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      billingCycle === 'annual'
                        ? 'bg-on-accent/20 text-on-accent'
                        : 'bg-green/15 text-green'
                    }`}
                  >
                    Save 20%
                  </span>
                </button>
              </div>
            </div>
          </header>

          {notice ? (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-wrap items-center justify-between gap-2 border-2 border-green/50 bg-green/10 px-4 py-3 font-sans text-xs font-medium text-fg"
            >
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="cursor-pointer font-sans text-xs font-semibold text-muted hover:text-fg"
              >
                Dismiss
              </button>
            </div>
          ) : null}

          {/* 3 Plan Cards */}
          <section
            aria-label="Subscription plans"
            className="grid grid-cols-1 gap-6 lg:grid-cols-3"
          >
            {PLANS.map((plan) => {
              const isCurrent = currentPlan === plan.id;
              const price = billingCycle === 'annual' ? plan.annualPrice : plan.monthlyPrice;

              return (
                <article
                  key={plan.id}
                  aria-label={`${plan.name} plan`}
                  className={`flex flex-col justify-between gap-6 border-2 bg-surface p-6 shadow-[4px_4px_0_0_#050507] ${
                    plan.popular ? 'border-accent' : 'border-border'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="m-0 font-sans text-lg font-bold text-fg">{plan.name}</h2>
                      {plan.popular ? <Badge tone="accent">Popular</Badge> : null}
                    </div>

                    <p className="m-0 font-sans text-xs text-muted">{plan.tagline}</p>

                    <div className="flex items-baseline gap-1 border-y-2 border-border py-4">
                      <span className="font-mono text-3xl font-bold text-fg">{price}</span>
                      <span className="font-sans text-xs text-muted">{plan.unit}</span>
                    </div>

                    <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                      {plan.features.map((feature) => (
                        <li
                          key={feature}
                          className="flex items-start gap-2 font-sans text-xs text-fg"
                        >
                          <span
                            aria-hidden="true"
                            className="mt-1 inline-block h-1.5 w-1.5 shrink-0 bg-green"
                          />
                          <span>{feature}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Button
                    type="button"
                    variant={isCurrent ? 'ghost' : plan.popular ? 'primary' : 'ghost'}
                    disabled={isCurrent}
                    className="w-full py-2.5 text-xs"
                    onClick={() => handleSelectPlan(plan)}
                  >
                    {isCurrent ? 'Current Plan' : 'Select Plan'}
                  </Button>
                </article>
              );
            })}
          </section>

          {/* Bottom 2-column section: Saved Payment Method + Invoice History */}
          <section className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Saved Payment Method */}
            <div
              aria-label="Saved payment method"
              className="px-card space-y-4 p-5 lg:col-span-5"
            >
              <div className="flex items-center justify-between gap-2 border-b-2 border-border pb-3">
                <h2 className="m-0 font-sans text-base font-semibold text-fg">
                  Saved Payment Method
                </h2>
                <Badge tone="neutral">Default</Badge>
              </div>

              <div className="flex items-center justify-between gap-3 border-2 border-border bg-bg p-4">
                <div className="space-y-1">
                  <p className="m-0 font-sans text-sm font-semibold text-fg">
                    Visa •••• 4242
                  </p>
                  <p className="m-0 font-mono text-xs text-muted">Expires 08/2028</p>
                </div>
                <span className="border-2 border-border bg-surface px-2.5 py-1 font-mono text-xs font-bold text-accent">
                  VISA
                </span>
              </div>

              <div className="space-y-1 text-xs">
                <p className="m-0 font-sans text-muted">
                  Billing email:{' '}
                  <span className="font-mono text-fg">
                    {user?.email ?? 'billing@example.com'}
                  </span>
                </p>
                <p className="m-0 font-sans text-muted">
                  Mock payment card shown for frontend preview only.
                </p>
              </div>
            </div>

            {/* Invoice History */}
            <div aria-label="Invoice history" className="px-card space-y-4 p-5 lg:col-span-7">
              <div className="flex items-center justify-between gap-2 border-b-2 border-border pb-3">
                <h2 className="m-0 font-sans text-base font-semibold text-fg">
                  Invoice History
                </h2>
                <span className="font-mono text-xs text-muted">
                  {MOCK_INVOICES.length} invoices
                </span>
              </div>

              <DataTable
                caption="Invoice history"
                columns={INVOICE_COLUMNS}
                rows={MOCK_INVOICES}
                getRowKey={(row) => row.id}
                emptyMessage="No invoices yet."
              />
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
