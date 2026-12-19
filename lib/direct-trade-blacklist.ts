export type DirectTradeBlacklistItem = {
  id: string;
  profileId: string | null;
  companyName: string;
  personName: string;
  region: string;
  phoneDisplay: string;
  phoneRaw?: string;
  maskPhone: boolean;
  incidentDate: string | null;
  reason: string;
  createdAt: string;
};

export type DirectTradeBlacklistMemberHit = {
  id: string;
  companyName: string;
  personName: string;
  region: string;
  phone: string;
  label: string;
};

export type DirectTradeBlacklistSaveInput = {
  id?: string;
  profileId?: string | null;
  companyName: string;
  personName: string;
  region: string;
  phone: string;
  maskPhone: boolean;
  incidentDate: string;
  reason: string;
};
