import { proposalStatuses, type ProposalStatus } from "../lib/proposals";
import { Badge } from "./catalyst/badge";

export function ProposalStatusBadge({ status }: { status: ProposalStatus }) {
  const { label, color } = proposalStatuses[status];
  return <Badge color={color}>{label}</Badge>;
}
