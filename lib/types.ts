export type MemberType = "company" | "freelancer";
export type MemberStatus = "pending" | "approved" | "rejected";
export type ActivityPurpose = "request" | "perform" | "both";
export type JobStatus = "open" | "matched" | "cancelled" | "completed";
export type BannerSlot = "top" | "bottom";

export type Profile = {
  id: string;
  member_type: MemberType;
  company_name: string;
  contact_name: string;
  phone: string;
  base_location: string;
  activity_purpose: ActivityPurpose;
  points: number;
  id_photo_path: string | null;
  status: MemberStatus;
  is_admin: boolean;
  created_at: string;
  updated_at: string;
};

export type RegionRow = {
  sido: string;
  sigungu: string;
};

export type ProfileWithRegions = Profile & {
  profile_regions: RegionRow[];
};

export type Job = {
  id: string;
  requester_id: string;
  sido: string;
  sigungu: string;
  address_detail: string;
  work_type: string;
  visit_at: string;
  description: string;
  fee: number;
  status: JobStatus;
  matched_profile_id: string | null;
  matched_at: string | null;
  completed_at?: string | null;
  last_cancel_reason?: string | null;
  last_cancelled_at?: string | null;
  notified_count: number;
  send_alimtalk?: boolean;
  target_notify_count?: number;
  points_charged?: number;
  created_at: string;
};

export type JobSummary = Pick<
  Job,
  "id" | "sido" | "sigungu" | "work_type" | "visit_at" | "description" | "fee" | "status" | "completed_at"
> & {
  requester_id?: string;
  requester_label?: string;
  created_at?: string;
  is_requester?: boolean;
  has_applied?: boolean;
  applicant_count?: number;
  my_role_label?: string;
};

export type JobApplicant = {
  applicationId: string;
  applicantId: string;
  memberType: MemberType;
  companyName: string;
  contactName: string;
  baseLocation: string;
  status: "pending" | "selected" | "rejected" | "withdrawn";
  hasIdPhoto: boolean;
  createdAt: string;
  regions: RegionRow[];
};

export type Banner = {
  id: string;
  slot: BannerSlot;
  title: string;
  body: string;
  image_url: string | null;
  link_url: string | null;
  active: boolean;
  updated_at: string;
};

export type JobDetail = {
  id: string;
  sido: string;
  sigungu: string;
  addressDetail: string;
  workType: string;
  visitAt: string;
  description: string;
  fee: number;
  status: JobStatus;
  createdAt: string;
  notifiedCount: number;
  requesterId: string;
  matchedProfileId: string | null;
  completedAt: string | null;
  lastCancelReason: string | null;
  lastCancelledAt: string | null;
  isRequester: boolean;
  isAccepter: boolean;
  showContacts: boolean;
  requesterLabel: string | null;
  accepterLabel: string | null;
  requesterPhone: string | null;
  accepterPhone: string | null;
  requesterName: string | null;
  accepterName: string | null;
  requesterCompany: string | null;
  accepterCompany: string | null;
  accepterHasIdPhoto?: boolean;
};

export type MatchedWorkerProfile = {
  jobId: string;
  jobSido: string;
  jobSigungu: string;
  jobWorkType: string;
  jobVisitAt: string;
  jobStatus: JobStatus;
  jobCompletedAt: string | null;
  workerId: string;
  memberType: MemberType;
  companyName: string;
  contactName: string;
  phone: string;
  baseLocation: string;
  status: MemberStatus;
  hasIdPhoto: boolean;
  regions: RegionRow[];
};

export type MatchingMember = {
  profile_id: string;
  member_type: MemberType;
  company_name: string;
  contact_name: string;
  phone: string;
};

export type AdDurationMonths = 1 | 2 | 3 | 4 | 5 | 6;

export type AdPermission = {
  profile_id: string;
  enabled: boolean;
  duration_months: AdDurationMonths;
  starts_at: string;
  expires_at: string;
  granted_by: string | null;
  created_at: string;
  updated_at: string;
};

export type AdSlide = {
  id: string;
  owner_id: string | null;
  created_by: string | null;
  slot_order: number;
  badge: string;
  title: string;
  subtitle: string;
  banner_image_url: string | null;
  body: string;
  detail_image_urls: string[];
  cta_label: string;
  cta_url: string | null;
  contact_name: string;
  contact_phone: string;
  active: boolean;
  duration_months: AdDurationMonths;
  starts_at: string;
  expires_at: string;
  created_at: string;
  updated_at: string;
  is_placeholder?: boolean;
};
