// Types mirror the back-end contract v0.2.x (/workspace/idaho-gop-site/wiki/contract/schemas).
export type ISODate = string | null;
export type UnitType =
  | 'state_party' | 'executive_committee' | 'region' | 'county' | 'legislative_district'
  | 'precinct' | 'auxiliary' | 'auxiliary_chapter' | 'elected_body' | 'government';
export type TermStatus = 'current' | 'incoming' | 'outgoing' | 'former' | 'vacant' | 'unknown';
export interface Ref { id: string; name: string; type?: string }
export interface Source {
  id: string; url: string | null; title: string | null; publisher: string;
  kind: 'official_party' | 'government' | 'news' | 'advocacy' | 'social' | 'archive' | 'other';
  is_archive: boolean; retrieved: ISODate; published?: ISODate;
}
export type SourcesMap = Record<string, Source>;
export interface Term {
  id: string; position_id: string; role_title: string; seat?: string | null;
  unit_id: string; unit_name: string; unit_type: UnitType;
  person_id: string | null; person_name: string | null; status: TermStatus;
  start_date: ISODate; start_precision: string; end_date: ISODate; end_precision: string;
  confidence?: 'likely' | null; note?: string | null; source_ids: string[]; as_of: ISODate;
  flags: string[]; sort?: number; district_id?: string | null;
}
export interface Link {
  kind: string; url: string; label: string; platform?: string | null; handle?: string | null; source_ids: string[]; as_of: ISODate;
}
export interface VulnRace {
  year: number | null; type: string | null; office: string | null; district: string | null; result: string | null;
  unopposed: boolean | null; candidate_pct: number | null; margin_pct: number | null;
}
export interface Vulnerability {
  label: 'Uncontested' | 'Competitive' | 'Lean' | 'Likely' | 'Safe' | 'Lost' | string; method: string;
  thresholds: Record<string, number>; margin_pct: number | null; election_used: VulnRace | null;
  primary: VulnRace | null; general: VulnRace | null;
}
export interface Redirect { from: string; to: string; reason: string }
export interface PositionRec {
  issue: string; stance: string; kind: string; item: string; date: ISODate; detail: string | null;
  bill_id?: string | null; source_ids: string[]; as_of: ISODate;
}
export interface ElectionRec {
  year: number | null; date: ISODate; type: string | null; office: string | null; district: string | null;
  party: string | null; votes: number | null; pct: number | null; opponents: string | null;
  total_votes: number | null; margin_votes: number | null; margin_pct: number | null;
  result: string | null; unopposed: boolean | null; source_ids: string[]; as_of: ISODate;
}
export interface Change { date: ISODate; kind: string; summary: string }
export interface PersonPage {
  contract_version: string; type: 'person'; id: string; slug: string; name: string; aliases: string[];
  identity_note?: string | null; former_slugs?: string[];
  headline?: string | null; photo?: { file: string; source_url: string | null; as_of: ISODate } | null;
  terms: Term[]; bio_md?: string | null; bio_source_ids?: string[]; controversies_md?: string | null;
  links: Link[]; positions: PositionRec[]; positions_checked?: boolean; elections: ElectionRec[];
  disputes: { id: string; title: string }[]; related_units?: Ref[]; history?: Change[];
  flags: string[]; as_of: ISODate; sources: SourcesMap; vulnerability?: Vulnerability | null;
}
export interface UnitPage {
  contract_version: string; type: 'unit'; id: string; slug: string; unit_type: UnitType; name: string;
  number?: number | null; parent: Ref | null; breadcrumb: Ref[]; children: Ref[]; counties?: Ref[]; region?: Ref | null;
  counts: { seats: number; named: number; vacant: number; unknown: number; precincts?: number };
  terms: Term[]; elected_terms?: Term[]; precinct_terms?: Term[]; links: Link[];
  election_notes_md?: string | null; gaps: string[]; rules_note?: string | null;
  disputes: { id: string; title: string }[]; history?: Change[]; flags: string[]; as_of: ISODate; sources: SourcesMap;
  related?: Ref[]; area_note?: string | null;
  faction_notes?: { md: string; participants: Ref[]; source_ids: string[]; as_of: ISODate } | null;
}
export interface DisputeAccount {
  actor: Ref | null; actor_name: string; stance: string; kind: string; date: ISODate; text: string;
  source_ids: string[]; as_of: ISODate;
}
export interface DisputePage {
  contract_version: string; type: 'dispute'; id: string; title: string;
  kind: 'lawsuit' | 'censure' | 'internal_dispute' | 'other'; status: string;
  date_start?: ISODate; date_end?: ISODate; subjects: Ref[]; accounts: DisputeAccount[];
  participants?: Ref[]; sides?: { label: string; actor: Ref | null; source_ids: string[] }[];
  neutrality_note: string; as_of: ISODate; sources: SourcesMap;
}
export interface IndexEntry {
  id: string; type: 'person' | 'unit' | 'dispute'; title: string; subtitle: string | null;
  unit_type?: UnitType | null; aliases: string[]; region: string | null; levels: string[];
  has_photo?: boolean; status?: string | null;
}
export interface Manifest {
  contract_version: string; generated_at: string; as_of: ISODate;
  counts: Record<string, number>; files: Record<string, string>; changelog?: Change[];
  disclaimer: string;
}
