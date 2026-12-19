export type MemberType = "company" | "freelancer";
export type MemberStatus = "pending" | "approved" | "rejected";
export type ActivityPurpose = "request" | "perform" | "both";
export type IdPhotoKind = "id_photo" | "company_logo";
export type JobStatus = "open" | "matched" | "cancelled" | "completed";
export type BannerSlot = "top" | "bottom";
export type AdMarketCategory =
  | "POS 및 주변기기"
  | "소모품"
  | "대행.서비스"
  | "업무제휴"
  | "기타";

export type WorkerRatingStats = {
  totalScore: number;
  ratingCount: number;
  averageScore10: number;
  averageStars5: number;
  completedCount: number;
};

export type JobRatingRecord = {
  id: string;
  jobId: string;
  requesterId: string;
  workerId: string;
  score: number;
  createdAt: string;
};

export type Profile = {
  id: string;
  member_type: MemberType;
  company_name: string;
  business_number?: string | null;
  business_verify_status?: "verified" | "unverified" | "check_failed" | null;
  contact_name: string;
  job_title?: string | null;
  phone: string;
  company_phone?: string | null;
  postcode?: string | null;
  company_address?: string | null;
  company_address_detail?: string | null;
  base_location: string;
  activity_purpose: ActivityPurpose;
  id_photo_path: string | null;
  id_photo_kind?: IdPhotoKind;
  rating_total_score?: number;
  rating_count?: number;
  completed_job_count?: number;
  withdrawn_at?: string | null;
  withdraw_reason?: string | null;
  suspended_at?: string | null;
  activity_days?: number[] | null;
  activity_start_hour?: number | null;
  activity_end_hour?: number | null;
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
  permanently_blocked?: boolean;
  suspended_reason?: string | null;
  suspended_by?: string | null;
  prior_suspension_match?: boolean;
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
  rating_reminder_sent_at?: string | null;
  completion_reminder_sent_at?: string | null;
  completion_reminder_count?: number;
  last_cancel_reason?: string | null;
  last_cancelled_at?: string | null;
  notified_count: number;
  van_company?: string | null;
  pos_program?: string | null;
  created_at: string;
};

export type JobSummary = Pick<
  Job,
  "id" | "sido" | "sigungu" | "work_type" | "visit_at" | "description" | "fee" | "status" | "completed_at"
> & {
  requester_id?: string;
  requester_label?: string;
  matched_profile_id?: string | null;
  matched_worker_label?: string | null;
  matched_worker_stats?: WorkerRatingStats | null;
  rating_score?: number | null;
  rated_at?: string | null;
  created_at?: string;
  is_requester?: boolean;
  has_applied?: boolean;
  applicant_count?: number;
  applicants?: JobApplicant[];
  my_role_label?: string;
};

export type JobApplicant = {
  applicationId: string;
  applicantId: string;
  memberType: MemberType;
  companyName: string;
  contactName: string;
  phone: string;
  companyPhone?: string | null;
  baseLocation: string;
  status: "pending" | "selected" | "rejected" | "withdrawn";
  hasIdPhoto: boolean;
  idPhotoKind: IdPhotoKind;
  createdAt: string;
  regions: RegionRow[];
  ratingStats: WorkerRatingStats;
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
  vanCompany?: string | null;
  posProgram?: string | null;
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
  accepterIdPhotoKind?: IdPhotoKind;
  accepterRatingStats?: WorkerRatingStats | null;
  jobRating?: JobRatingRecord | null;
};

export type MatchedWorkerProfile = {
  businessNumber: string | null;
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
  companyPhone?: string | null;
  companyAddress?: string | null;
  companyAddressDetail?: string | null;
  baseLocation: string;
  status: MemberStatus;
  hasIdPhoto: boolean;
  idPhotoKind: IdPhotoKind;
  regions: RegionRow[];
  ratingStats: WorkerRatingStats;
  jobRating?: JobRatingRecord | null;
};

export type MatchingMember = {
  profile_id: string;
  member_type: MemberType;
  company_name: string;
  contact_name: string;
  phone: string;
  rating_stats?: WorkerRatingStats;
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

export type AdPlacement = "home" | "market" | "jobs";

export type AdPartnerLink = {
  id: string;
  partner_name: string;
  token: string;
  placement: AdPlacement;
  slot_order: number;
  category: AdMarketCategory;
  slide_id: string | null;
  duration_months: AdDurationMonths;
  starts_at: string;
  expires_at: string;
  enabled: boolean;
  content_published: boolean;
  created_at: string;
};

export type AdSlide = {
  id: string;
  owner_id: string | null;
  created_by: string | null;
  placement: AdPlacement;
  slot_order: number;
  category: AdMarketCategory;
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
