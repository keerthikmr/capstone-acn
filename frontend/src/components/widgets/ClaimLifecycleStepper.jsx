import { CheckCircle2, Clock, FileCheck, ShieldAlert, Sparkles } from 'lucide-react';

export default function ClaimLifecycleStepper({ claim }) {
  if (!claim) return null;

  const status = String(claim.claimStatus || '').toUpperCase();
  const hasAssessment = Boolean(claim.latestAssessment);
  const docVerified = Boolean(claim.documentVerified);
  const isFinal = status === 'APPROVED' || status === 'REJECTED';

  const steps = [
    {
      label: '1. Submitted',
      sub: claim.claimDate,
      state: 'done',
      icon: FileCheck,
    },
    {
      label: '2. AI & Rules Check',
      sub: hasAssessment ? (claim.latestAssessment.deterministicEligible ? 'Passed' : 'Flagged') : 'Pending',
      state: hasAssessment ? (claim.latestAssessment.deterministicEligible ? 'done' : 'active') : 'active',
      icon: Sparkles,
    },
    {
      label: '3. Doc Verification',
      sub: docVerified
        ? 'Verified'
        : claim.documentStatus === 'REJECTED'
          ? 'Rejected'
          : claim.documentsAttached
            ? 'Pending Check'
            : 'Not Attached',
      state: docVerified
        ? 'done'
        : claim.documentStatus === 'REJECTED' || status === 'PENDING_DOCUMENTS'
          ? 'rejected'
          : 'active',
      icon: Clock,
    },
    {
      label: '4. Final Decision',
      sub: isFinal ? status : 'Under Review',
      state: status === 'APPROVED' ? 'done' : status === 'REJECTED' ? 'rejected' : 'pending',
      icon: status === 'REJECTED' ? ShieldAlert : CheckCircle2,
    },
  ];

  return (
    <div className="stepper" aria-label="Claim Lifecycle Progress">
      {steps.map((step) => {
        const Icon = step.icon;
        return (
          <div key={step.label} className={`step-item ${step.state}`}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 700 }}>
              <Icon size={14} />
              <span>{step.label}</span>
            </div>
            <span style={{ opacity: 0.9, fontSize: '0.73rem' }}>{step.sub}</span>
          </div>
        );
      })}
    </div>
  );
}
