export type InvitationSlot = { id: string; start_time: string; end_time: string };

export type PendingInvitation = {
  invitation_id: string;
  request_id: string;
  inviter_name: string | null;
  topic: string | null;
  role_domain: string | null;
  level: string | null;
  interview_types: string[] | null;
  description: string | null;
  slots: InvitationSlot[];
};
